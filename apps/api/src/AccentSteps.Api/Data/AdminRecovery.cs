using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;

namespace AccentSteps.Api.Data;

internal static class AdminRecovery
{
	private const string Provider = "AccentSteps.AdminRecovery";
	private const int LifetimeSeconds = 3600;

	// Offline only. No database or Render credentials are needed to prepare a reset.
	public static void Prepare()
	{
		Console.Error.Write("Existing admin email: ");
		var email = Console.ReadLine()?.Trim();
		Console.Error.Write("New password: ");
		var password = ReadPassword();
		Console.Error.Write("Repeat new password: ");
		if (ReadPassword() != password || string.IsNullOrWhiteSpace(email) ||
			email.Length > 256 || email.Contains('|') || password.Length is < 16 or > 256 ||
			!password.Any(char.IsAsciiDigit) || !password.Any(char.IsAsciiLetterLower) ||
			!password.Any(char.IsAsciiLetterUpper) || password.All(char.IsLetterOrDigit))
			throw new InvalidOperationException("Check email and matching passwords. Use 16–256 characters with uppercase, lowercase, a digit and a symbol.");

		var hash = new PasswordHasher<IdentityUser>().HashPassword(new IdentityUser(), password);
		Console.WriteLine($"{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}|{email}|{hash}");
	}

	private static string ReadPassword()
	{
		if (Console.IsInputRedirected) return Console.ReadLine() ?? "";
		var buffer = new StringBuilder();
		while (true)
		{
			var key = Console.ReadKey(intercept: true);
			if (key.Key == ConsoleKey.Enter)
			{
				Console.Error.WriteLine();
				return buffer.ToString();
			}
			if (key.Key == ConsoleKey.Backspace && buffer.Length > 0) buffer.Length--;
			else if (!char.IsControl(key.KeyChar)) buffer.Append(key.KeyChar);
		}
	}

	public static async Task ApplyAsync(WebApplication app, UserManager<IdentityUser> users, AppDbContext db)
	{
		var request = app.Configuration["Beta:AdminRecovery"];
		if (string.IsNullOrWhiteSpace(request)) return;

		var parts = request.Split('|');
		var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
		var email = app.Configuration["Beta:AdminEmail"]?.Trim();
		if (parts.Length != 3 || !long.TryParse(parts[0], out var issued) ||
			issued > now || issued <= now - LifetimeSeconds || string.IsNullOrWhiteSpace(email) ||
			!string.Equals(parts[1], email, StringComparison.OrdinalIgnoreCase) ||
			!IsPreparedHash(parts[2]))
		{
			app.Logger.LogWarning("Ignored invalid or expired admin recovery request.");
			return;
		}

		await using var transaction = await db.Database.BeginTransactionAsync();
		var admin = await users.FindByEmailAsync(email);
		if (admin is null || !await users.IsInRoleAsync(admin, "Admin") ||
			!string.Equals(admin.UserName, email, StringComparison.OrdinalIgnoreCase))
		{
			app.Logger.LogWarning("Admin recovery target did not match an existing administrator.");
			return;
		}

		// Keep a receipt per hash, even after later resets. A stale deployment must
		// never restore a previous password or repeatedly clear a login lockout.
		var receipt = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(parts[2])));
		if (await users.GetAuthenticationTokenAsync(admin, Provider, receipt) is not null)
			return;

		admin.PasswordHash = parts[2];
		admin.LockoutEnd = null;
		admin.AccessFailedCount = 0;
		if (!(await users.UpdateSecurityStampAsync(admin)).Succeeded ||
			!(await users.SetAuthenticationTokenAsync(admin, Provider, receipt, "used")).Succeeded)
			throw new InvalidOperationException("Admin recovery could not be committed.");

		await transaction.CommitAsync();
		app.Logger.LogInformation("Admin recovery completed. Remove the temporary recovery setting.");
	}

	// Accept the fixed Identity V3 format emitted by the offline tool only.
	private static bool IsPreparedHash(string hash)
	{
		// Marker 1, HMAC-SHA512, 100,000 iterations, 16-byte salt, 32-byte subkey.
		Span<byte> bytes = stackalloc byte[61];
		return hash.Length == 84 && Convert.TryFromBase64String(hash, bytes, out var length) &&
			length == bytes.Length && Convert.ToBase64String(bytes) == hash &&
			bytes[..13].SequenceEqual(new byte[] { 1, 0, 0, 0, 2, 0, 1, 134, 160, 0, 0, 0, 16 });
	}
}

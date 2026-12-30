using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace AccentSteps.Api.Data;

internal static class BetaDeployment
{
	public static string ConnectionString(IConfiguration config) => new NpgsqlConnectionStringBuilder
	{
		Host = Required(config, "PGHOST"),
		Port = int.Parse(Required(config, "PGPORT")),
		Database = Required(config, "PGDATABASE"),
		Username = Required(config, "PGUSER"),
		Password = Required(config, "PGPASSWORD"),
		MaxPoolSize = 10
	}.ConnectionString;

	// The free Render service has one instance and no pre-deploy command.
	// Run before accepting traffic and fail startup if the database isn't ready.
	public static async Task InitializeAsync(WebApplication app)
	{
		foreach (var key in new[] { "AzureSpeech:Region", "AzureSpeech:Key", "OpenAI:Key" })
			Required(app.Configuration, key);

		await using var scope = app.Services.CreateAsyncScope();
		var services = scope.ServiceProvider;
		var db = services.GetRequiredService<AppDbContext>();
		await db.Database.MigrateAsync();
		await EnsureRolesAsync(services);

		var users = services.GetRequiredService<UserManager<IdentityUser>>();
		if ((await users.GetUsersInRoleAsync("Admin")).Count != 0)
		{
			await AdminRecovery.ApplyAsync(app, users, db);
			return;
		}

		// First setup only. Never promote an existing user or replace a password.
		var email = Required(app.Configuration, "Beta:AdminEmail").Trim();
		var hash = Required(app.Configuration, "Beta:AdminPasswordHash");
		if (!hash.StartsWith("AQAAAA", StringComparison.Ordinal) ||
			Convert.FromBase64String(hash).Length < 61)
			throw new InvalidOperationException("Expected a hashed ASP.NET Identity password.");

		await using var transaction = await db.Database.BeginTransactionAsync();
		var admin = new IdentityUser { UserName = email, Email = email, PasswordHash = hash };
		if (!(await users.CreateAsync(admin)).Succeeded ||
			!(await users.AddToRoleAsync(admin, "Admin")).Succeeded)
			throw new InvalidOperationException("Could not create the initial beta administrator.");
		await transaction.CommitAsync();
	}

	public static async Task EnsureRolesAsync(IServiceProvider services)
	{
		var roles = services.GetRequiredService<RoleManager<IdentityRole>>();
		foreach (var name in new[] { "Admin", "BetaTester" })
		{
			if (await roles.RoleExistsAsync(name)) continue;
			if (!(await roles.CreateAsync(new IdentityRole(name))).Succeeded)
				throw new InvalidOperationException($"Failed to create role '{name}'.");
		}
	}

	private static string Required(IConfiguration config, string key) =>
		!string.IsNullOrWhiteSpace(config[key]) ? config[key]!
			: throw new InvalidOperationException($"Missing beta setting: {key}.");
}

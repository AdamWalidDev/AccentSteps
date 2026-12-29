using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Text;
using AccentSteps.Api.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace AccentSteps.Api.Services;

internal sealed class BetaSignupLinks(AppDbContext db)
{
	private static string Digest(string token) =>
		Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));

	public async Task<BetaInvitation> IssueAsync(CancellationToken cancellationToken)
	{
		await db.BetaSignupLinks.Where(link => link.ExpiresAt <= DateTimeOffset.UtcNow)
			.ExecuteDeleteAsync(cancellationToken);

		var token = RandomNumberGenerator.GetHexString(64);
		db.BetaSignupLinks.Add(new BetaSignupLink
		{
			TokenHash = Digest(token),
			ExpiresAt = DateTimeOffset.UtcNow.AddHours(24)
		});
		await db.SaveChangesAsync(cancellationToken);
		return new BetaInvitation(null, token);
	}

	private IQueryable<BetaSignupLink> Active(string token)
	{
		var hash = Digest(token);
		return db.BetaSignupLinks.Where(link =>
			link.TokenHash == hash && link.ExpiresAt > DateTimeOffset.UtcNow);
	}

	public Task<bool> IsActiveAsync(string token, CancellationToken cancellationToken) =>
		token is { Length: 64 } ? Active(token).AnyAsync(cancellationToken) : Task.FromResult(false);

	public async Task<IResult> AcceptAsync(string token, string? email, string password,
		UserManager<IdentityUser> users, CancellationToken cancellationToken)
	{
		if (token is not { Length: 64 }) return Results.BadRequest();

		email = email?.Trim();
		if (string.IsNullOrEmpty(email) || email.Length > 256 || !new EmailAddressAttribute().IsValid(email))
			return InvalidEmail();

		// Deleting the row claims the link once, even on concurrent submissions.
		// Every early return rolls back the claim along with any partial account.
		await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
		if (await Active(token).ExecuteDeleteAsync(cancellationToken) != 1)
			return Results.BadRequest();

		try
		{
			// Possession of this link grants a beta seat, not proof of mailbox ownership.
			var user = new IdentityUser { Email = email, UserName = email };
			var created = await users.CreateAsync(user, password);
			if (!created.Succeeded)
			{
				var errors = created.Errors.Where(e => e.Code.StartsWith("Password", StringComparison.Ordinal))
					.Select(e => e.Description).ToArray();
				return errors.Length == 0 ? InvalidEmail() : Results.UnprocessableEntity(new { errors });
			}

			if (!(await users.AddToRoleAsync(user, "BetaTester")).Succeeded)
				return Results.Problem("Could not assign the beta tester role.");

			await transaction.CommitAsync(cancellationToken);
			return Results.NoContent();
		}
		catch (DbUpdateException ex) when (ex.InnerException is PostgresException
			{ SqlState: PostgresErrorCodes.UniqueViolation })
		{
			return InvalidEmail();
		}
	}

	private static IResult InvalidEmail() => Results.UnprocessableEntity(new
	{
		errors = new[] { "Use a valid email address that isn’t already registered." }
	});
}

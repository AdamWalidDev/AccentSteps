using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using AccentSteps.Api.Data;
using AccentSteps.Api.Services;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace AccentSteps.Api.Endpoints;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record InviteBetaTesterRequest(string Email, bool Replace = false);

public static class AdminEndpoints
{
	public static void MapAdminEndpoints(this WebApplication app)
	{
		app.MapPost("/admin/beta-links", async (HttpContext context, IAntiforgery antiforgery,
			BetaSignupLinks links, CancellationToken cancellationToken) =>
		{
			context.Response.Headers.CacheControl = "no-store";
			if (!await antiforgery.IsRequestValidAsync(context)) return Results.BadRequest();
			return Results.Ok(await links.IssueAsync(cancellationToken));
		})
		.RequireAuthorization("AdminOnly")
		.DisableCookieRedirect();

		app.MapPost("/admin/beta-testers", InviteBetaTester)
			.RequireAuthorization("AdminOnly")
			.DisableCookieRedirect();
	}

	private static async Task<IResult> InviteBetaTester(
		InviteBetaTesterRequest request, HttpContext context, IAntiforgery antiforgery,
		UserManager<IdentityUser> users, AppDbContext db, CancellationToken cancellationToken)
	{
		context.Response.Headers.CacheControl = "no-store";
		if (!await antiforgery.IsRequestValidAsync(context)) return Results.BadRequest();

		var email = request.Email?.Trim();
		if (string.IsNullOrEmpty(email) || email.Length > 256 ||
			!new EmailAddressAttribute().IsValid(email))
			return Results.BadRequest();

		var user = await users.FindByEmailAsync(email);
		if (user is not null)
		{
			if (!await BetaInvitation.IsPendingAsync(users, user))
				return Results.Conflict();

			if (!request.Replace)
				return Results.Conflict(new { pending = true });

			// A replacement invalidates every earlier invitation for this pending account.
			if (!(await users.UpdateSecurityStampAsync(user)).Succeeded)
				return Results.Conflict();
		}
		else
		{
			if (request.Replace) return Results.Conflict();

			user = new IdentityUser { Email = email, UserName = email };
			await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
			try
			{
				var created = await users.CreateAsync(user);
				if (!created.Succeeded)
					return created.Errors.Any(e => e.Code is "DuplicateEmail" or "DuplicateUserName")
						? Results.Conflict() : Results.BadRequest();

				if (!(await users.AddToRoleAsync(user, "BetaTester")).Succeeded)
					return Results.Problem("Could not assign the beta tester role.");

				await transaction.CommitAsync(cancellationToken);
			}
			catch (DbUpdateException ex) when (ex.InnerException is PostgresException
				{ SqlState: PostgresErrorCodes.UniqueViolation })
			{
				return Results.Conflict();
			}
		}

		var invite = await BetaInvitation.CreateAsync(users, user);
		return Results.Ok(invite);
	}
}

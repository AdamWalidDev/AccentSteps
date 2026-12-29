using AccentSteps.Api.Services;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Identity;

namespace AccentSteps.Api.Endpoints;

public sealed record LoginRequest(string Email, string Password);

public sealed record AcceptInvitationRequest(BetaInvitation Invite, string Password, string? Email = null);

public static class AuthEndpoints
{
	public static void MapAuthEndpoints(this WebApplication app)
	{
		var invitations = app.MapGroup("/auth/invitations").AllowAnonymous();

		invitations.MapPost("/preview", async (BetaInvitation invite, HttpContext context,
			IAntiforgery antiforgery, UserManager<IdentityUser> users, BetaSignupLinks links,
			CancellationToken cancellationToken) =>
		{
			context.Response.Headers.CacheControl = "no-store";
			if (!await antiforgery.IsRequestValidAsync(context)) return Results.BadRequest();

			if (invite.UserId is null)
			{
				if (!await links.IsActiveAsync(invite.Token, cancellationToken)) return Results.BadRequest();
				return Results.Ok(new { chooseEmail = true });
			}

			var user = await invite.VerifyAsync(users);
			if (user is null) return Results.BadRequest();

			return Results.Ok(new { user.Email });
		});

		invitations.MapPost("/accept", async (AcceptInvitationRequest request, HttpContext context,
			IAntiforgery antiforgery, UserManager<IdentityUser> users, BetaSignupLinks links,
			CancellationToken cancellationToken) =>
		{
			context.Response.Headers.CacheControl = "no-store";
			if (!await antiforgery.IsRequestValidAsync(context) || request.Invite is null)
				return Results.BadRequest();

			if (string.IsNullOrEmpty(request.Password) || request.Password.Length > 256)
				return Results.UnprocessableEntity(new { errors = new[] { "Choose a password of up to 256 characters." } });

			if (request.Invite.UserId is null)
				return await links.AcceptAsync(request.Invite.Token, request.Email, request.Password,
					users, cancellationToken);

			// An invitation for a specific address must stay bound to that account.
			if (request.Email is not null) return Results.BadRequest();
			var user = await request.Invite.VerifyAsync(users);
			if (user is null) return Results.BadRequest();

			// Identity validates the password and changes the security stamp on success.
			var added = await users.AddPasswordAsync(user, request.Password);
			if (added.Succeeded) return Results.NoContent();

			var errors = added.Errors.Where(e => e.Code.StartsWith("Password", StringComparison.Ordinal))
				.Select(e => e.Description).ToArray();
			return errors.Length == 0 ? Results.BadRequest() : Results.UnprocessableEntity(new { errors });
		});

		app.MapPost("/auth/login", async (
			LoginRequest request,
			SignInManager<IdentityUser> signInManager,
			IAntiforgery antiforgery,
			HttpContext context) =>
		{
			if (!await antiforgery.IsRequestValidAsync(context))
				return Results.BadRequest();

			if (string.IsNullOrWhiteSpace(request.Email) ||
				string.IsNullOrEmpty(request.Password))
				return Results.BadRequest();

			var result = await signInManager.PasswordSignInAsync(
				request.Email.Trim(),
				request.Password,
				isPersistent: false,
				lockoutOnFailure: true
			);

			if (!result.Succeeded)
				return Results.Unauthorized();

			return Results.Ok(new { message = "Login successful." });
		});

		app.MapGet("/auth/me", (HttpContext context) => TypedResults.Ok(new
		{
			email = context.User.Identity?.Name,
			isAdmin = context.User.IsInRole("Admin"),
			isBetaTester = context.User.IsInRole("BetaTester")
		})).RequireAuthorization();

		app.MapPost("/auth/logout", async (
			SignInManager<IdentityUser> signInManager,
			IAntiforgery antiforgery,
			HttpContext context) =>
		{
			if (!await antiforgery.IsRequestValidAsync(context))
				return Results.BadRequest();

			await signInManager.SignOutAsync();
			return Results.Ok(new { message = "Logout successful." });
		})
		.RequireAuthorization()
		.DisableCookieRedirect();
	}
}

using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Identity;

namespace AccentSteps.Api.Endpoints;

public sealed record LoginRequest(string Email, string Password);

public static class AuthEndpoints
{
	public static void MapAuthEndpoints(this WebApplication app)
	{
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

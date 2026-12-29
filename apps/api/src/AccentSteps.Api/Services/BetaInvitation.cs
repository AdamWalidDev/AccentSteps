using Microsoft.AspNetCore.Identity;

namespace AccentSteps.Api.Services;

// A null user ID is a private signup link. No Identity user exists until acceptance.
public sealed record BetaInvitation(string? UserId, string Token)
{
	private const string Purpose = "AccentSteps.BetaInvitation.v1";

	public static async Task<BetaInvitation> CreateAsync(UserManager<IdentityUser> users, IdentityUser user)
	{
		var token = await users.GenerateUserTokenAsync(user, TokenOptions.DefaultProvider, Purpose);
		return new BetaInvitation(user.Id, token);
	}

	// Only passwordless accounts with exactly the BetaTester role can be invited.
	public static async Task<bool> IsPendingAsync(UserManager<IdentityUser> users, IdentityUser user) =>
		!await users.HasPasswordAsync(user) && await users.GetRolesAsync(user) is ["BetaTester"];

	public async Task<IdentityUser?> VerifyAsync(UserManager<IdentityUser> users)
	{
		if (!Guid.TryParseExact(UserId, "D", out _) || string.IsNullOrEmpty(Token) || Token.Length > 2048)
			return null;

		var user = await users.FindByIdAsync(UserId);
		if (user is null || !await users.VerifyUserTokenAsync(user, TokenOptions.DefaultProvider, Purpose, Token)
			|| !await IsPendingAsync(users, user))
			return null;

		return user;
	}
}

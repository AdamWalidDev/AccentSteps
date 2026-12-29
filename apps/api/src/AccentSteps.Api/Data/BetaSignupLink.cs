using System.ComponentModel.DataAnnotations;

namespace AccentSteps.Api.Data;

public sealed class BetaSignupLink
{
	[Key, MaxLength(64)]
	public required string TokenHash { get; init; }
	public DateTimeOffset ExpiresAt { get; init; }
}

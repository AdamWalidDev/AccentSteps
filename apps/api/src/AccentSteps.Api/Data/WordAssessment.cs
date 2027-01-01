using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Data;

// A completed take contributes at most one outcome per catalog word.
// History belongs to the account and survives expiry of the recovery receipt.
[PrimaryKey(nameof(UserId), nameof(TakeId), nameof(WordId))]
[Index(nameof(UserId), nameof(TargetLocale), nameof(WordId), nameof(AssessedOn))]
public sealed class WordAssessment
{
	public required string UserId { get; init; }
	[ForeignKey(nameof(UserId))]
	public IdentityUser User { get; init; } = null!;
	public required Guid TakeId { get; init; }
	public required string TargetLocale { get; init; }
	public required string WordId { get; init; }
	public required DateOnly AssessedOn { get; init; }
	public required bool Passed { get; init; }
	public ICollection<SoundAssessment> Sounds { get; } = [];
}

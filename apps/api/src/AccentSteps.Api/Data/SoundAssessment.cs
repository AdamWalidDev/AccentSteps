using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Data;

// The parent supplies the account, take, word, accent and local assessment date.
[PrimaryKey(nameof(UserId), nameof(TakeId), nameof(WordId), nameof(Phoneme))]
[Index(nameof(UserId), nameof(Phoneme))]
public sealed class SoundAssessment
{
	public string UserId { get; private set; } = null!;
	public Guid TakeId { get; private set; }
	public string WordId { get; private set; } = null!;
	public WordAssessment WordAssessment { get; private set; } = null!;
	public required string Phoneme { get; init; }
	public required bool Passed { get; init; }
}

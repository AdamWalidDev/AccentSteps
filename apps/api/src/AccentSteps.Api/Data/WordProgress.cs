using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Data;

[PrimaryKey(nameof(UserId), nameof(TargetLocale), nameof(WordId))]
[Index(nameof(UserId), nameof(TargetLocale), nameof(NextReviewDate))]
public sealed class WordProgress : ReviewSchedule
{
	private WordProgress() { }

	public required string WordId { get; init; }

	// Use a stable catalog word ID and the learner's local date for all assessments.
	public static WordProgress FromMiss(string userId, string targetLocale, string wordId, DateOnly localDate)
	{
		ArgumentException.ThrowIfNullOrWhiteSpace(userId);
		ArgumentException.ThrowIfNullOrWhiteSpace(targetLocale);
		ArgumentException.ThrowIfNullOrWhiteSpace(wordId);

		var progress = new WordProgress { UserId = userId, TargetLocale = targetLocale, WordId = wordId };
		progress.RecordMiss(localDate);
		return progress;
	}
}

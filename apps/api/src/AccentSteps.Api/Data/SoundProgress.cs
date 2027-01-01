using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Data;

[PrimaryKey(nameof(UserId), nameof(TargetLocale), nameof(Phoneme))]
[Index(nameof(UserId), nameof(TargetLocale), nameof(NextReviewDate))]
public sealed class SoundProgress : ReviewSchedule
{
	private SoundProgress() { }

	public required string Phoneme { get; init; }
	public DateOnly LastMissedOn { get; private set; }
	public int MissedDays { get; private set; }

	public static SoundProgress FromMiss(string userId, string targetLocale, string phoneme, DateOnly localDate)
	{
		ArgumentException.ThrowIfNullOrWhiteSpace(userId);
		ArgumentException.ThrowIfNullOrWhiteSpace(targetLocale);
		ArgumentException.ThrowIfNullOrWhiteSpace(phoneme);

		var progress = new SoundProgress { UserId = userId, TargetLocale = targetLocale, Phoneme = phoneme };
		progress.RecordMiss(localDate);
		return progress;
	}

	public override void RecordMiss(DateOnly localDate)
	{
		if (localDate < LastAssessedOn) return;

		// Count days in the current review cycle, never individual words or retakes.
		if (NextReviewDate is null) MissedDays = 1;
		else if (localDate > LastMissedOn) MissedDays++;
		LastMissedOn = localDate;
		base.RecordMiss(localDate);
	}
}

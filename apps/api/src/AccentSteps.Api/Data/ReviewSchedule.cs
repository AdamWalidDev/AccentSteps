using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Data;

// Word and sound schedules use the same intervals but advance independently.
public abstract class ReviewSchedule
{
	private static readonly int[] ReviewDays = [1, 3, 7, 14];

	public required string UserId { get; init; }
	[ForeignKey(nameof(UserId))]
	public IdentityUser User { get; init; } = null!;
	public required string TargetLocale { get; init; }

	[ConcurrencyCheck]
	public int ReviewStage { get; private set; }
	[ConcurrencyCheck]
	public DateOnly LastAssessedOn { get; private set; }
	public DateOnly? LastAdvancedOn { get; private set; }
	public DateOnly? NextReviewDate { get; private set; }

	internal void RecordOutcome(bool passed, DateOnly localDate)
	{
		if (passed) RecordSuccess(localDate);
		else RecordMiss(localDate);
	}

	public virtual void RecordMiss(DateOnly localDate)
	{
		if (localDate < LastAssessedOn) return;

		LastAssessedOn = localDate;
		ReviewStage = 0;
		NextReviewDate = localDate.AddDays(ReviewDays[0]);
	}

	public void RecordSuccess(DateOnly localDate)
	{
		if (localDate < LastAssessedOn) return;

		LastAssessedOn = localDate;
		// An early retake cannot advance a review or undo a miss from today.
		if (NextReviewDate is not { } due || localDate < due || LastAdvancedOn == localDate) return;

		LastAdvancedOn = localDate;
		ReviewStage++;
		NextReviewDate = ReviewStage < ReviewDays.Length ? localDate.AddDays(ReviewDays[ReviewStage]) : null;
	}
}

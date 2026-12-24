using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Data;

[PrimaryKey(nameof(UserId), nameof(UsageDate))]
public class DailyFeedbackUsage
{
	public string UserId { get; set; } = null!;
	public DateOnly UsageDate { get; set; }
	public int FeedbackCount { get; set; }
}

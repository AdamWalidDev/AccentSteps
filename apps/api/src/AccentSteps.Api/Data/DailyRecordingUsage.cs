using Microsoft.EntityFrameworkCore;
namespace AccentSteps.Api.Data;

[PrimaryKey(nameof(UserId), nameof(UsageDate))]	
public class DailyRecordingUsage
{
	public string UserId { get; set; } = null!;
	public DateOnly UsageDate{ get; set; }
	public int RecordingCount { get; set; }
}
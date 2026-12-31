using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Data;

[PrimaryKey(nameof(UserId), nameof(PracticeDate))]
[Index(nameof(PracticeDate))]
public sealed class DailyPracticeActivity
{
	public required string UserId { get; set; }
	[ForeignKey(nameof(UserId))]
	public IdentityUser User { get; set; } = null!;
	public DateOnly PracticeDate { get; set; }
	public int RecordingStarts { get; set; }
	public int Retakes { get; set; }
	public int CompletedRecordings { get; set; }
	public int LocalRetakes { get; set; }
	public int GuidedRetakes { get; set; }
	public int PronunciationChecks { get; set; }
	public int ComparisonsAvailable { get; set; }
	public int ComparisonPlays { get; set; }
	public int ExamplePlays { get; set; }
}

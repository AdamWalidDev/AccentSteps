using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Data;

// Freeze the choices at first use. Later practice updates completion, not the set.
[PrimaryKey(nameof(UserId), nameof(TargetLocale), nameof(PracticeDate))]
public sealed class DailyRecommendation
{
	public required string UserId { get; init; }
	[ForeignKey(nameof(UserId))]
	public IdentityUser User { get; init; } = null!;
	public required string TargetLocale { get; init; }
	public required DateOnly PracticeDate { get; init; }
	public required int PassageId { get; init; }
	public string? Phoneme { get; init; }
	public required string[] ReviewWordIds { get; init; }
	public string? NewWordId { get; init; }
	public string[] CompletedWordIds { get; private set; } = [];

	public bool MarkPractised(string wordId)
	{
		if (wordId != NewWordId && !ReviewWordIds.Contains(wordId)) return false;
		if (!CompletedWordIds.Contains(wordId)) CompletedWordIds = [.. CompletedWordIds, wordId];
		return true;
	}
}

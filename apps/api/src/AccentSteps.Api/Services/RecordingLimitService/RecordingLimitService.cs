using AccentSteps.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Services;

public sealed class RecordingLimitService(AppDbContext db)
{
	private const int DailyLimit = 10;

	public async Task<int> RemainingAsync(string userId, CancellationToken cancellationToken)
	{
		var today = DateOnly.FromDateTime(DateTime.UtcNow);
		var used = await db.DailyRecordingUsages
			.Where(d => d.UserId == userId && d.UsageDate == today)
			.Select(d => d.RecordingCount)
			.SingleOrDefaultAsync(cancellationToken);
		return Math.Max(0, DailyLimit - used);
	}

	public async Task<bool> TryConsumeAsync(
		string userId,
		CancellationToken cancellationToken)
	{
		var today = DateOnly.FromDateTime(DateTime.UtcNow);

		var rowsAffected = await db.Database.ExecuteSqlAsync($"""
			INSERT INTO "DailyRecordingUsages" AS d ("UserId", "UsageDate", "RecordingCount")
			VALUES ({userId}, {today}, 1)
			ON CONFLICT ("UserId", "UsageDate") DO UPDATE
			SET "RecordingCount" = d."RecordingCount" + 1
			WHERE d."RecordingCount" < {DailyLimit}
			""", cancellationToken);

		return rowsAffected == 1;
	}
}

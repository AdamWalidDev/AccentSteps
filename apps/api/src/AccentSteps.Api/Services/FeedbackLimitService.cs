using AccentSteps.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Services;

public sealed class FeedbackLimitService(AppDbContext db)
{
	private const int DailyLimit = 30;

	public async Task<bool> TryConsumeAsync(string userId, CancellationToken cancellationToken)
	{
		var today = DateOnly.FromDateTime(DateTime.UtcNow);

		// Reserve the request in one statement, even when several words are selected at once.
		var rowsAffected = await db.Database.ExecuteSqlAsync($"""
			INSERT INTO "DailyFeedbackUsages" AS d ("UserId", "UsageDate", "FeedbackCount")
			VALUES ({userId}, {today}, 1)
			ON CONFLICT ("UserId", "UsageDate") DO UPDATE
			SET "FeedbackCount" = d."FeedbackCount" + 1
			WHERE d."FeedbackCount" < {DailyLimit}
			""", cancellationToken);

		return rowsAffected == 1;
	}
}

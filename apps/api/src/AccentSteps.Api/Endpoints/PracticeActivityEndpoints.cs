using System.Security.Claims;
using System.Text.Json.Serialization;
using AccentSteps.Api.Data;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Endpoints;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record PracticeAction(string Action);

public static class PracticeActivityEndpoints
{
	private const int WindowDays = 30;

	public static void MapPracticeActivityEndpoints(this WebApplication app)
	{
		app.MapPost("/practice-activity", CountAction)
			.WithMetadata(new RequestSizeLimitAttribute(64))
			.RequireAuthorization("BetaAccess")
			.DisableCookieRedirect();

		app.MapGet("/admin/practice-activity", Summary)
			.RequireAuthorization("AdminOnly")
			.DisableCookieRedirect();
	}

	private static async Task<IResult> CountAction(
		PracticeAction request, HttpContext context, IAntiforgery antiforgery,
		AppDbContext db, CancellationToken cancellationToken)
	{
		var userId = context.User.FindFirstValue(ClaimTypes.NameIdentifier);
		if (userId is null || context.User.IsInRole("Admin")) return Results.Forbid();
		if (!await antiforgery.IsRequestValidAsync(context)) return Results.BadRequest();

		var action = request.Action;
		if (action is not ("record" or "retake" or "comparison" or "example"))
			return Results.BadRequest();

		var today = DateOnly.FromDateTime(DateTime.UtcNow);
		// Expire old counters and increment atomically, including concurrent plays in other tabs.
		await db.Database.ExecuteSqlAsync($"""
			WITH expired AS (
				DELETE FROM "DailyPracticeActivities" WHERE "PracticeDate" < {today.AddDays(1 - WindowDays)}
			)
			INSERT INTO "DailyPracticeActivities" AS d
				("UserId", "PracticeDate", "RecordingStarts", "Retakes", "ComparisonPlays", "ExamplePlays")
			VALUES ({userId}, {today}, {(action is "record" or "retake" ? 1 : 0)},
				{(action == "retake" ? 1 : 0)}, {(action == "comparison" ? 1 : 0)}, {(action == "example" ? 1 : 0)})
			ON CONFLICT ("UserId", "PracticeDate") DO UPDATE SET
				"RecordingStarts" = d."RecordingStarts" + EXCLUDED."RecordingStarts",
				"Retakes" = d."Retakes" + EXCLUDED."Retakes",
				"ComparisonPlays" = d."ComparisonPlays" + EXCLUDED."ComparisonPlays",
				"ExamplePlays" = d."ExamplePlays" + EXCLUDED."ExamplePlays"
			""", cancellationToken);
		return Results.NoContent();
	}

	private static async Task<IResult> Summary(
		HttpContext context, AppDbContext db, CancellationToken cancellationToken)
	{
		context.Response.Headers.CacheControl = "no-store";
		var today = DateOnly.FromDateTime(DateTime.UtcNow);
		var from = today.AddDays(1 - WindowDays);
		var testers = await db.DailyPracticeActivities
			.Where(day => day.PracticeDate >= from && day.PracticeDate <= today)
			.GroupBy(day => day.UserId)
			.Select(days => new
			{
				Sessions = days.Count(),
				Starts = days.Sum(day => (long)day.RecordingStarts),
				Retakes = days.Sum(day => (long)day.Retakes),
				Comparisons = days.Sum(day => (long)day.ComparisonPlays),
				Examples = days.Sum(day => (long)day.ExamplePlays)
			})
			.ToListAsync(cancellationToken);

		// One session per active UTC day. Only totals leave the server.
		return Results.Ok(new
		{
			WindowDays,
			ActiveTesters = testers.Count,
			RecordingStarts = testers.Sum(t => t.Starts),
			RecordingTesters = testers.Count(t => t.Starts > 0),
			Retakes = testers.Sum(t => t.Retakes),
			RetakingTesters = testers.Count(t => t.Retakes > 0),
			ComparisonPlays = testers.Sum(t => t.Comparisons),
			ComparisonTesters = testers.Count(t => t.Comparisons > 0),
			ExamplePlays = testers.Sum(t => t.Examples),
			ExampleTesters = testers.Count(t => t.Examples > 0),
			ReturningSessions = testers.Sum(t => t.Sessions - 1),
			ReturningTesters = testers.Count(t => t.Sessions > 1)
		});
	}
}

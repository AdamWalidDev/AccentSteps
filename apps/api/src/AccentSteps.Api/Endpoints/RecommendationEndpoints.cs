using System.Security.Claims;
using System.Text.Json.Serialization;
using AccentSteps.Api.Services;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Mvc;

namespace AccentSteps.Api.Endpoints;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record CompletedPracticeWord(DateOnly PracticeDate, string WordId, int UtcOffsetMinutes = 0);

public static class RecommendationEndpoints
{
	public static void MapRecommendationEndpoints(this WebApplication app)
	{
		app.MapGet("/recommendations/daily", GetDaily)
			.RequireAuthorization("BetaAccess").DisableCookieRedirect();
		app.MapPost("/recommendations/daily/complete", Complete)
			.WithMetadata(new RequestSizeLimitAttribute(512))
			.RequireAuthorization("BetaAccess").DisableCookieRedirect();
	}

	private static async Task<IResult> GetDaily(int? utcOffsetMinutes, string? difficulty,
		HttpContext context, RecommendationService service, CancellationToken token)
	{
		context.Response.Headers.CacheControl = "private, no-store";
		var userId = context.User.FindFirstValue(ClaimTypes.NameIdentifier);
		if (string.IsNullOrEmpty(userId)) return Results.Forbid();
		if (utcOffsetMinutes is < -720 or > 840) return Results.BadRequest("Invalid UTC offset.");
		if (difficulty is not (null or "Beginner" or "Intermediate" or "Advanced"))
			return Results.BadRequest("Invalid lesson difficulty.");

		var today = DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(utcOffsetMinutes ?? 0));
		return Results.Ok(await service.GetDailyAsync(userId, today, difficulty, token));
	}

	private static async Task<IResult> Complete(CompletedPracticeWord request, HttpContext context,
		IAntiforgery antiforgery, RecommendationService service, CancellationToken token)
	{
		context.Response.Headers.CacheControl = "private, no-store";
		var userId = context.User.FindFirstValue(ClaimTypes.NameIdentifier);
		if (string.IsNullOrEmpty(userId)) return Results.Forbid();
		if (!await antiforgery.IsRequestValidAsync(context)) return Results.BadRequest();
		if (request.UtcOffsetMinutes is < -720 or > 840 || string.IsNullOrWhiteSpace(request.WordId))
			return Results.BadRequest();

		var today = DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(request.UtcOffsetMinutes));
		if (request.PracticeDate != today) return Results.Conflict("Reload today's practice.");
		return await service.CompleteAsync(userId, today, request.WordId, token)
			? Results.NoContent() : Results.NotFound();
	}
}

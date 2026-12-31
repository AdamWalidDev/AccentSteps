using AccentSteps.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace AccentSteps.Api.Endpoints;

public static class GuestTrialEndpoints
{
	private const int MaxBytes = 2 * 1024 * 1024;
	private const int MaxSeconds = 20;

	public static void MapGuestTrialEndpoints(this WebApplication app)
	{
		var root = Path.Combine(app.Environment.ContentRootPath, "Recordings");
		var slots = new SemaphoreSlim(3);

		app.MapGet("/admin/guest-trials", (GuestTrialService trials, HttpResponse response, CancellationToken token) =>
		{
			response.Headers.CacheControl = "private, no-store";
			return trials.SummaryAsync(token);
		}).RequireAuthorization("AdminOnly").DisableCookieRedirect();

		app.MapGet("/guest/usage", async (GuestTrialService trials, HttpContext context, CancellationToken token) =>
		{
			context.Response.Headers.CacheControl = "private, no-store";
			var id = trials.GetOrCreateGuest(context);
			return Results.Ok(new { status = await trials.StatusAsync(id, DateTimeOffset.UtcNow, token) });
		}).RequireRateLimiting("guest-usage");

		// Multipart form binding requires ASP.NET antiforgery validation. A check
		// cannot mint a new guest identity or accept a custom reference passage.
		app.MapPost("/guest/check", async (IFormFile? audio, HttpContext context, GuestTrialService trials,
			AudioConverter converter, SpeechRecognitionService speech, CancellationToken token) =>
		{
			context.Response.Headers.CacheControl = "private, no-store";
			if (trials.ReadGuest(context) is not { } id) return Results.BadRequest();
			var status = await trials.StatusAsync(id, DateTimeOffset.UtcNow, token);
			if (status != "available") return GuestTrialService.Refuse(status);
			if (!slots.Wait(0)) return GuestTrialService.Refuse("busy");
			try
			{
				return await RecordingsEndpoints.ProcessAudioAsync(root, audio, converter, app.Logger,
					MaxBytes, MaxSeconds, token, (_, wavPath, _) =>
						trials.SubmitAsync(id, (sample, stopping) =>
							speech.AssessPassageAsync(wavPath, sample, stopping), token));
			}
			finally
			{
				slots.Release();
			}
		}).WithMetadata(new RequestSizeLimitAttribute(MaxBytes + 64 * 1024))
			.RequireRateLimiting("guest-uploads");
	}
}

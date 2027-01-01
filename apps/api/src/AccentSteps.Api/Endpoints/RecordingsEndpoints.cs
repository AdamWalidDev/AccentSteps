using System.ComponentModel;
using AccentSteps.Api.Services;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

namespace AccentSteps.Api.Endpoints;

public static class RecordingsEndpoints
{
	private const int MaxAudioBytes = 5 * 1024 * 1024;
	// Allow multipart headers and the practice passage in addition to the audio.
	private const int MaxRequestBytes = MaxAudioBytes + 64 * 1024;

	public static void MapRecordingsEndpoints(this WebApplication app)
	{
		var recordingsRoot = Path.Combine(app.Environment.ContentRootPath, "Recordings");

		app.MapGet("/recordings/usage", async (ClaimsPrincipal user, HttpResponse response,
			RecordingLimitService limitService, CancellationToken cancellationToken) =>
		{
			response.Headers.CacheControl = "private, no-store";
			var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
			if (string.IsNullOrEmpty(userId)) return Results.Forbid();

			int? remaining = user.IsInRole("Admin")
				? null
				: await limitService.RemainingAsync(userId, cancellationToken);
			return Results.Ok(new { remaining });
		})
		.RequireAuthorization("BetaAccess")
		.DisableCookieRedirect();

		app.MapGet("/recordings/{takeId:guid}", async (Guid takeId, ClaimsPrincipal user, HttpResponse response,
			RecordingCheckService checks, CancellationToken cancellationToken) =>
		{
			response.Headers.CacheControl = "private, no-store";
			var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
			if (string.IsNullOrEmpty(userId)) return Results.Forbid();
			return await checks.RecoverAsync(userId, takeId, cancellationToken);
		})
		.RequireAuthorization("BetaAccess")
		.DisableCookieRedirect();

		app.MapPost("/recordings", async (IFormFile? audio, [FromForm] string? passage,
			[FromForm] Guid? takeId, [FromForm] bool? retry, [FromForm] int? utcOffsetMinutes,
			HttpResponse response,
			AudioConverter converter,
			SpeechRecognitionService speech,
			ClaimsPrincipal user,
			RecordingCheckService checks,
			CancellationToken cancellationToken) =>
		{
			response.Headers.CacheControl = "private, no-store";
			var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
			if (string.IsNullOrEmpty(userId)) return Results.Forbid();
			if (takeId == Guid.Empty || (retry == true && takeId is null))
				return Results.BadRequest("Please provide a valid take ID.");

			if (utcOffsetMinutes is < -720 or > 840)
				return Results.BadRequest("Please provide a valid UTC offset.");

			if (string.IsNullOrWhiteSpace(passage))
			{
				return Results.BadRequest("Please provide the passage text.");
			}

			// Older clients omit the ID. They can still submit independent checks.
			return await ProcessAudioAsync(recordingsRoot, audio, converter, app.Logger,
				MaxAudioBytes, AudioConverter.MaxDurationSeconds, cancellationToken,
				(recordingId, wavPath, file) => checks.SubmitAsync(userId, user.IsInRole("Admin"),
					takeId ?? Guid.NewGuid(), retry == true, recordingId, file, passage,
					token => speech.AssessPassageAsync(wavPath, passage, token), cancellationToken, utcOffsetMinutes ?? 0));
		})
		.WithMetadata(new RequestSizeLimitAttribute(MaxRequestBytes))
		.RequireAuthorization("BetaAccess")
		.DisableCookieRedirect();
	}

	internal static async Task<IResult> ProcessAudioAsync(string recordingsRoot, IFormFile? audio,
		AudioConverter converter, ILogger logger, int maxBytes, int maxSeconds, CancellationToken cancellationToken,
		Func<string, string, IFormFile, Task<IResult>> submit)
	{
		if (audio is null || audio.Length == 0)
		{
			return Results.BadRequest("Please provide a valid audio file.");
		}

		if (audio.Length > maxBytes)
			return Results.Problem($"Recordings must be {maxBytes / 1024 / 1024} MiB or smaller.", statusCode: StatusCodes.Status413PayloadTooLarge);

		var originalName = GetAudioFileName(audio.ContentType);
		if (originalName is null)
		{
			return Results.Problem("Unsupported audio format.", statusCode: StatusCodes.Status415UnsupportedMediaType);
		}

		var recordingId = Guid.NewGuid().ToString();
		var recordingFolder = Path.Combine(recordingsRoot, recordingId);
		Directory.CreateDirectory(recordingFolder);
		try
		{
			var audioPath = Path.Combine(recordingFolder, originalName);
			await using (var stream = File.Create(audioPath))
			{
				await audio.CopyToAsync(stream, cancellationToken);
			}

			var wavPath = Path.Combine(recordingFolder, "audio.wav");
			try
			{
				await converter.ConvertToWavAsync(audioPath, wavPath, cancellationToken, maxSeconds);
				if (AudioConverter.ExceedsDurationLimit(wavPath, maxSeconds))
					return Results.Problem($"Recordings must be {maxSeconds} seconds or shorter.",
						statusCode: StatusCodes.Status422UnprocessableEntity);
			}
			catch (InvalidDataException)
			{
				return Results.BadRequest("Could not read the audio. Please record another take.");
			}
			catch (Exception ex) when (ex is Win32Exception or TimeoutException)
			{
				logger.LogError(ex, "FFmpeg failed for recording {RecordingId}.", recordingId);
				return Results.Problem("Audio conversion is unavailable.", statusCode: StatusCodes.Status503ServiceUnavailable);
			}

			return await submit(recordingId, wavPath, audio);
		}
		finally
		{
			await DeleteRecordingAsync(recordingFolder, recordingId, logger);
		}
	}

	private static async Task DeleteRecordingAsync(string folder, string recordingId, ILogger logger)
	{
		// File handles can take a moment to close. Cleanup must outlive a canceled request.
		for (var attempt = 1; ; attempt++)
		{
			try
			{
				Directory.Delete(folder, recursive: true);
				return;
			}
			catch (DirectoryNotFoundException)
			{
				return;
			}
			catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
			{
				if (attempt == 3)
				{
					logger.LogError(ex, "Could not delete temporary audio for recording {RecordingId}.", recordingId);
					return;
				}

				await Task.Delay(100 * attempt, CancellationToken.None);
			}
		}
	}

	private static string? GetAudioFileName(string contentType)
	{
		// MediaRecorder can include codec parameters, e.g. audio/webm;codecs=opus.
		return contentType.Split(';', 2)[0].Trim().ToLowerInvariant() switch
		{
			"audio/webm" => "audio.webm",
			"audio/mp4" => "audio.m4a",
			"audio/ogg" => "audio.ogg",
			"audio/wav" or "audio/x-wav" => "original.wav",
			"audio/mpeg" => "audio.mp3",
			_ => null
		};
	}
}

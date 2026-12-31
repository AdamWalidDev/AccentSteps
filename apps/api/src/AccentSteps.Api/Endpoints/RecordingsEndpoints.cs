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

		app.MapPost("/recordings", async (IFormFile? audio, [FromForm] string? passage,
			AudioConverter converter,
			SpeechRecognitionService speech,
			ClaimsPrincipal user,
			RecordingLimitService limitService,
			CancellationToken cancellationToken) =>
		{
			if (audio is null || audio.Length == 0)
			{
				return Results.BadRequest("Please provide a valid audio file.");
			}

			if (audio.Length > MaxAudioBytes)
				return Results.Problem("Recordings must be 5 MiB or smaller.", statusCode: StatusCodes.Status413PayloadTooLarge);

			if (string.IsNullOrWhiteSpace(passage))
			{
				return Results.BadRequest("Please provide the passage text.");
			}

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
					await converter.ConvertToWavAsync(audioPath, wavPath, cancellationToken);
					if (AudioConverter.ExceedsDurationLimit(wavPath))
						return Results.Problem($"Recordings must be {AudioConverter.MaxDurationSeconds} seconds or shorter.",
							statusCode: StatusCodes.Status422UnprocessableEntity);
				}
				catch (InvalidDataException)
				{
					return Results.BadRequest("Could not read the audio. Please record another take.");
				}
				catch (Exception ex) when (ex is Win32Exception or TimeoutException)
				{
					app.Logger.LogError(ex, "FFmpeg failed for recording {RecordingId}.", recordingId);
					return Results.Problem("Audio conversion is unavailable.", statusCode: StatusCodes.Status503ServiceUnavailable);
				}

				if (!user.IsInRole("Admin"))
				{
					var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);

					if (string.IsNullOrEmpty(userId))
					{
						return Results.Forbid();
					}

					if (!await limitService.TryConsumeAsync(userId, cancellationToken))
					{
						return Results.StatusCode(
							StatusCodes.Status429TooManyRequests);
					}
				}
				SpeechAssessment? assessment = null;
				var canRetry = false;
				string message;
				try
				{
					assessment = await speech.AssessPassageAsync(wavPath, passage, cancellationToken);
					message = assessment is null
						? "No speech detected. Try recording again."
						: $"Pronunciation score: {assessment.PronunciationScore:F0}/100.";
				}
				catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
				{
					app.Logger.LogWarning("Assessment failed for recording {RecordingId} ({ErrorType}).",
						recordingId, ex.GetType().Name);
					canRetry = true;
					message = "Speech assessment is unavailable.";
				}

				return Results.Ok(new { message, recordingId, bytes = audio.Length, assessment, canRetry });
			}
			finally
			{
				await DeleteRecordingAsync(recordingFolder, recordingId, app.Logger);
			}
		})
		.WithMetadata(new RequestSizeLimitAttribute(MaxRequestBytes))
		.RequireAuthorization("BetaAccess")
		.DisableCookieRedirect();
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

using System.ComponentModel;
using AccentSteps.Api.Services;
using Microsoft.AspNetCore.Mvc;

namespace AccentSteps.Api.Endpoints;

public static class RecordingsEndpoints
{
	public static void MapRecordingsEndpoints(this WebApplication app)
	{
		var recordingsRoot = Path.Combine(app.Environment.ContentRootPath, "Recordings");

		app.MapPost("/recordings", async (IFormFile? audio, [FromForm] string? passage,
			AudioConverter converter, SpeechRecognitionService speech, CancellationToken cancellationToken) =>
		{
			if (audio is null || audio.Length == 0)
			{
				return Results.BadRequest("Please provide a valid audio file.");
			}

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
			var pendingFolder = recordingFolder + ".pending";

			// Publish the original, normalized audio and passage together.
			Directory.CreateDirectory(pendingFolder);
			try
			{
				var audioPath = Path.Combine(pendingFolder, originalName);
				await using (var stream = File.Create(audioPath))
				{
					await audio.CopyToAsync(stream, cancellationToken);
				}

				var passagePath = Path.Combine(pendingFolder, "passage.txt");
				await File.WriteAllTextAsync(passagePath, passage, cancellationToken);
				await converter.ConvertToWavAsync(audioPath, Path.Combine(pendingFolder, "audio.wav"), cancellationToken);
				Directory.Move(pendingFolder, recordingFolder);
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
			finally
			{
				if (Directory.Exists(pendingFolder))
				{
					Directory.Delete(pendingFolder, recursive: true);
				}
			}

			SpeechAssessment? assessment = null;
			string message;
			try
			{
				var wavPath = Path.Combine(recordingFolder, "audio.wav");
				assessment = await speech.AssessPassageAsync(wavPath, passage, cancellationToken);
				message = assessment is null
					? "Recording saved. No speech detected. Try recording again."
					: $"Recording saved. Pronunciation score: {assessment.PronunciationScore:F0}/100.";
			}
			catch (Exception ex) when (!cancellationToken.IsCancellationRequested)
			{
				app.Logger.LogWarning("Assessment failed for recording {RecordingId} ({ErrorType}).",
					recordingId, ex.GetType().Name);
				message = "Recording saved. Speech assessment is unavailable.";
			}

			return Results.Ok(new
			{
				message,
				recordingId,
				bytes = audio.Length,
				assessment
			});
		});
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

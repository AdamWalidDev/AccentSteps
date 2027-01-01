using System.Text.Json.Serialization;
using Microsoft.CognitiveServices.Speech;
using Microsoft.CognitiveServices.Speech.Audio;
using Microsoft.CognitiveServices.Speech.PronunciationAssessment;

namespace AccentSteps.Api.Services;

// A missing score in a feedback request must not be interpreted as zero.
public sealed record PhonemeScore(string Phoneme, [property: JsonRequired] double Accuracy);
public sealed record WordScore(string Word, [property: JsonRequired] double Accuracy, string ErrorType,
	PhonemeScore[] Phonemes, double? StartMs = null, double? DurationMs = null);
public sealed record SpeechAssessment(string Transcript, double PronunciationScore, WordScore[] Words);

public sealed class SpeechRecognitionService(IConfiguration configuration)
{
	public const string TargetLocale = "en-US";

	public async Task<SpeechAssessment?> AssessPassageAsync(
		string wavPath, string passage, CancellationToken cancellationToken = default)
	{
		ArgumentException.ThrowIfNullOrWhiteSpace(passage);
		cancellationToken.ThrowIfCancellationRequested();

		var key = configuration["AzureSpeech:Key"];
		var region = configuration["AzureSpeech:Region"];
		if (string.IsNullOrWhiteSpace(key) || string.IsNullOrWhiteSpace(region))
		{
			throw new InvalidOperationException("Set AzureSpeech:Key and AzureSpeech:Region before using speech recognition.");
		}

		var config = SpeechConfig.FromSubscription(key, region);
		config.OutputFormat = OutputFormat.Detailed;
		config.RequestWordLevelTimestamps();
		using var audio = AudioConfig.FromWavFileInput(wavPath);
		using var recognizer = new SpeechRecognizer(config, TargetLocale, audio);
		// Continuous recognition keeps listening through pauses. It doesn't support miscue detection.
		var assessment = new PronunciationAssessmentConfig(
			passage, GradingSystem.HundredMark, Granularity.Phoneme, enableMiscue: false);
		assessment.PhonemeAlphabet = "IPA";
		assessment.ApplyTo(recognizer);

		var segments = new List<SpeechAssessment>();
		var finished = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
		recognizer.Recognized += (_, e) =>
		{
			try
			{
				var segment = ReadSegment(e.Result);
				if (segment is not null)
				{
					segments.Add(segment);
				}
			}
			catch (Exception ex)
			{
				finished.TrySetException(ex);
			}
		};
		recognizer.Canceled += (_, e) =>
		{
			if (e.Reason == CancellationReason.Error)
			{
				finished.TrySetException(new InvalidOperationException($"Azure Speech error ({e.ErrorCode})."));
			}
			else
			{
				finished.TrySetResult();
			}
		};
		recognizer.SessionStopped += (_, _) => finished.TrySetResult();

		// Allow the recording's duration (16 kHz, 16-bit mono) plus time for Azure to respond.
		var duration = TimeSpan.FromSeconds(new FileInfo(wavPath).Length / 32000d);
		using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
		timeout.CancelAfter(duration + TimeSpan.FromSeconds(30));
		await recognizer.StartContinuousRecognitionAsync().WaitAsync(timeout.Token);
		try
		{
			await finished.Task.WaitAsync(timeout.Token);
		}
		finally
		{
			await recognizer.StopContinuousRecognitionAsync().WaitAsync(TimeSpan.FromSeconds(5));
		}

		var allWords = segments.SelectMany(s => s.Words).ToArray();
		if (allWords.Length == 0)
		{
			return null;
		}

		// Weight each segment by the number of words it contributed.
		var score = segments.Sum(s => s.PronunciationScore * s.Words.Length) / allWords.Length;
		return new SpeechAssessment(string.Join(" ", segments.Select(s => s.Transcript)), Math.Round(score, 1), allWords);
	}

	private static SpeechAssessment? ReadSegment(SpeechRecognitionResult result)
	{
		// Silence can produce an empty recognition result with no assessment.
		if (result.Reason != ResultReason.RecognizedSpeech || string.IsNullOrWhiteSpace(result.Text))
		{
			return null;
		}

		var scores = PronunciationAssessmentResult.FromResult(result);
		if (scores?.Words is null)
		{
			return null;
		}

		// Offsets are measured from the start of the entire take, even after a pause.
		var timings = result.Best()?.FirstOrDefault()?.Words?.ToArray();
		var assessed = scores.Words.ToArray();
		var words = assessed.Select((word, index) =>
		{
			// Pair by position so repeated words keep their own audio.
			var timing = timings?.Length == assessed.Length ? timings[index] : null;
			var matched = timing is { Offset: >= 0, Duration: > 0 }
				&& string.Equals(timing.Word, word.Word, StringComparison.OrdinalIgnoreCase);
			return new WordScore(
				word.Word,
				word.AccuracyScore,
				word.ErrorType,
				word.Phonemes?
					.Where(sound => double.IsFinite(sound.AccuracyScore))
					.Select(sound => new PhonemeScore(sound.Phoneme, sound.AccuracyScore))
					.ToArray() ?? [],
				matched ? TimeSpan.FromTicks(timing!.Offset).TotalMilliseconds : null,
				matched ? TimeSpan.FromTicks(timing!.Duration).TotalMilliseconds : null);
		}).ToArray();
		if (!double.IsFinite(scores.PronunciationScore) || words.Any(word => !double.IsFinite(word.Accuracy)))
		{
			throw new InvalidDataException("Azure returned an invalid pronunciation score.");
		}

		return new SpeechAssessment(result.Text, scores.PronunciationScore, words);
	}
}

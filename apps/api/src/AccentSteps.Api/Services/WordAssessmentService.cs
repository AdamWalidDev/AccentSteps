using AccentSteps.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Services;

public sealed class WordAssessmentService(AppDbContext db)
{
	// Match reviewThreshold in focusWord.ts. Do not infer a sound from a word score.
	private const double ReviewThreshold = 80;

	private static string WordId(string word) =>
		word.Trim().Trim('.', ',', '!', '?', ';', ':').Replace('’', '\'').ToLowerInvariant();

	private static bool Reliable(WordScore word) =>
		word.ErrorType is "None" or "Mispronunciation" &&
		word.Accuracy is >= 0 and <= 100 &&
		word.StartMs is >= 0 && word.DurationMs is > 0 &&
		word.StartMs + word.DurationMs <= AudioConverter.MaxDurationSeconds * 1000;

	private static List<WordAssessment> Outcomes(string userId, Guid takeId, DateOnly localDate,
		string passage, SpeechAssessment assessment)
	{
		var targets = passage.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)
			.Select(WordId).Where(PracticeCatalog.WordIds.Contains).ToHashSet();
		var outcomes = new List<WordAssessment>();
		foreach (var group in assessment.Words.Where(Reliable).GroupBy(word => WordId(word.Word)))
		{
			if (!targets.Contains(group.Key)) continue;
			// A repeated word with both a pass and a miss is inconclusive.
			var passed = group.First().Accuracy >= ReviewThreshold;
			if (group.Any(word => (word.Accuracy >= ReviewThreshold) != passed)) continue;

			var outcome = new WordAssessment
			{
				UserId = userId, TakeId = takeId, TargetLocale = SpeechRecognitionService.TargetLocale,
				WordId = group.Key, AssessedOn = localDate, Passed = passed
			};
			foreach (var sound in SoundOutcomes(group)) outcome.Sounds.Add(sound);
			outcomes.Add(outcome);
		}
		return outcomes;
	}

	private static IEnumerable<SoundAssessment> SoundOutcomes(IEnumerable<WordScore> words)
	{
		var scores = words.SelectMany(word => word.Phonemes ?? [])
			.Where(sound => sound is { Accuracy: >= 0 and <= 100 })
			.GroupBy(sound => PracticeSounds.Normalize(sound.Phoneme));
		foreach (var group in scores)
		{
			if (group.Key is null) continue;
			var passed = group.First().Accuracy >= ReviewThreshold;
			if (group.All(sound => (sound.Accuracy >= ReviewThreshold) == passed))
				yield return new SoundAssessment { Phoneme = group.Key, Passed = passed };
		}
	}

	public async Task RecordAsync(string userId, Guid takeId, DateOnly localDate, string passage,
		SpeechAssessment assessment, CancellationToken cancellationToken)
	{
		var outcomes = Outcomes(userId, takeId, localDate, passage, assessment);
		if (outcomes.Count == 0) return;

		const string locale = SpeechRecognitionService.TargetLocale;
		await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
		// Serialize only the short database writes for this learner, including creation
		// of a first schedule when two different passages finish at the same time.
		await db.LockPracticeAsync(userId, cancellationToken);
		if (await db.WordAssessments.AnyAsync(row => row.UserId == userId && row.TakeId == takeId, cancellationToken))
			return;

		db.WordAssessments.AddRange(outcomes);
		var ids = outcomes.Select(word => word.WordId).ToArray();
		var schedules = await db.WordProgress
			.Where(row => row.UserId == userId && row.TargetLocale == locale && ids.Contains(row.WordId))
			.ToDictionaryAsync(row => row.WordId, cancellationToken);

		foreach (var word in outcomes)
		{
			if (schedules.TryGetValue(word.WordId, out var progress))
				progress.RecordOutcome(word.Passed, localDate);
			else if (!word.Passed)
				db.WordProgress.Add(WordProgress.FromMiss(userId, locale, word.WordId, localDate));
		}

		await UpdateSoundsAsync(userId, locale, localDate, outcomes, cancellationToken);

		var daily = await db.DailyRecommendations.SingleOrDefaultAsync(row =>
			row.UserId == userId && row.TargetLocale == locale && row.PracticeDate == localDate, cancellationToken);
		if (daily is not null)
			foreach (var id in ids) daily.MarkPractised(id);
		await db.SaveChangesAsync(cancellationToken);
		await transaction.CommitAsync(cancellationToken);
	}

	private async Task UpdateSoundsAsync(string userId, string locale, DateOnly localDate,
		List<WordAssessment> words, CancellationToken cancellationToken)
	{
		// Preserve per-word evidence, but only move a sound's schedule once per
		// take, and only when its scored words agree.
		var outcomes = words.SelectMany(word => word.Sounds)
			.GroupBy(sound => sound.Phoneme)
			.Where(group => group.All(sound => sound.Passed == group.First().Passed))
			.Select(group => group.First()).ToArray();
		if (outcomes.Length == 0) return;

		var phonemes = outcomes.Select(sound => sound.Phoneme).ToArray();
		var schedules = await db.SoundProgress
			.Where(row => row.UserId == userId && row.TargetLocale == locale && phonemes.Contains(row.Phoneme))
			.ToDictionaryAsync(row => row.Phoneme, cancellationToken);

		foreach (var sound in outcomes)
		{
			if (schedules.TryGetValue(sound.Phoneme, out var progress))
				progress.RecordOutcome(sound.Passed, localDate);
			else if (!sound.Passed)
				db.SoundProgress.Add(SoundProgress.FromMiss(userId, locale, sound.Phoneme, localDate));
		}
	}
}

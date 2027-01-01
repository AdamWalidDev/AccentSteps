using AccentSteps.Api.Data;
using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Services;

public sealed class RecommendationService(AppDbContext db)
{
	private const string Locale = SpeechRecognitionService.TargetLocale;
	private const int RecentDays = 30;

	public async Task<DailyPractice> GetDailyAsync(string userId, DateOnly today, string? difficulty,
		CancellationToken token)
	{
		var existing = db.DailyRecommendations.AsNoTracking().Where(row =>
			row.UserId == userId && row.TargetLocale == Locale && row.PracticeDate == today);
		if (await existing.SingleOrDefaultAsync(token) is { } cached) return DailyPractice.From(cached);

		await using var transaction = await db.Database.BeginTransactionAsync(token);
		await db.LockPracticeAsync(userId, token);
		// Another tab might have chosen the set while we waited for the account lock.
		var set = await existing.SingleOrDefaultAsync(token);
		if (set is null)
		{
			set = await BuildAsync(userId, today, difficulty, token);
			db.DailyRecommendations.Add(set);
			await db.SaveChangesAsync(token);
		}
		await transaction.CommitAsync(token);
		return DailyPractice.From(set);
	}

	public async Task<bool> CompleteAsync(string userId, DateOnly today, string wordId, CancellationToken token)
	{
		await using var transaction = await db.Database.BeginTransactionAsync(token);
		await db.LockPracticeAsync(userId, token);
		var set = await db.DailyRecommendations.SingleOrDefaultAsync(row =>
			row.UserId == userId && row.TargetLocale == Locale && row.PracticeDate == today, token);
		if (set is null || !set.MarkPractised(wordId)) return false;

		// Completing a local exercise does not assess it or move a review date.
		await db.SaveChangesAsync(token);
		await transaction.CommitAsync(token);
		return true;
	}

	private async Task<DailyRecommendation> BuildAsync(string userId, DateOnly today, string? difficulty,
		CancellationToken token)
	{
		var since = today.AddDays(1 - RecentDays);
		var schedule = await db.WordProgress.AsNoTracking()
			.Where(row => row.UserId == userId && row.TargetLocale == Locale)
			.Select(row => new { row.WordId, row.NextReviewDate }).ToDictionaryAsync(row => row.WordId, token);
		var sounds = await db.SoundProgress.AsNoTracking()
			.Where(row => row.UserId == userId && row.TargetLocale == Locale && row.NextReviewDate <= today)
			.ToListAsync(token);

		// Count days, not takes. Retrying one word many times is a single day's evidence.
		var history = await db.WordAssessments
			.Where(row => row.UserId == userId && row.TargetLocale == Locale && row.AssessedOn <= today)
			.GroupBy(row => row.WordId)
			.Select(group => new
			{
				WordId = group.Key,
				Misses = group.Where(row => !row.Passed && row.AssessedOn >= since)
					.Select(row => row.AssessedOn).Distinct().Count()
			}).ToDictionaryAsync(row => row.WordId, row => row.Misses, token);

		int WordPriority(string id) => Repeats(history.GetValueOrDefault(id));
		var due = schedule.Values
			.Where(row => row.NextReviewDate <= today && PracticeCatalog.WordIds.Contains(row.WordId))
			.OrderByDescending(row => WordPriority(row.WordId)).ThenBy(row => row.NextReviewDate)
			.ThenBy(row => row.WordId, StringComparer.Ordinal).Select(row => row.WordId).ToArray();

		if (sounds.Count > 0)
		{
			var seen = history.Keys.Concat(schedule.Keys).ToHashSet();
			var practised = await db.DailyRecommendations
				.Where(row => row.UserId == userId && row.TargetLocale == Locale && row.PracticeDate < today &&
					row.NewWordId != null && row.CompletedWordIds.Contains(row.NewWordId))
				.Select(row => row.NewWordId!).Distinct().ToListAsync(token);
			seen.UnionWith(practised);

			// A mixed take does not count as a missed sound. A sound may need work
			// even when the learner passed the word containing it.
			var dueSounds = sounds.Select(sound => sound.Phoneme).ToArray();
			var misses = await db.SoundAssessments
				.Where(row => row.UserId == userId && !row.Passed && dueSounds.Contains(row.Phoneme) &&
					row.WordAssessment.TargetLocale == Locale && row.WordAssessment.AssessedOn >= since &&
					row.WordAssessment.AssessedOn <= today &&
					!db.SoundAssessments.Any(other => other.UserId == row.UserId && other.TakeId == row.TakeId &&
						other.Phoneme == row.Phoneme && other.Passed))
				.Select(row => new { row.Phoneme, row.WordId, row.WordAssessment.AssessedOn })
				.Distinct().ToListAsync(token);
			var evidence = misses.ToLookup(row => row.Phoneme);
			int SoundPriority(SoundProgress sound) => Repeats(Math.Min(sound.MissedDays,
				evidence[sound.Phoneme].Select(row => row.AssessedOn).Distinct().Count()));

			foreach (var sound in sounds.OrderByDescending(SoundPriority).ThenBy(row => row.NextReviewDate)
				.ThenBy(row => row.Phoneme, StringComparer.Ordinal))
			{
				var observed = evidence[sound.Phoneme].GroupBy(row => row.WordId)
					.OrderByDescending(group => group.Count()).ThenBy(group => group.Key, StringComparer.Ordinal)
					.Select(group => group.Key).Where(PracticeCatalog.WordIds.Contains).ToArray();
				var examples = PracticeCatalog.ExamplesFor(sound.Phoneme);
				var related = examples.Concat(observed).ToHashSet();
				// Keep the highest ranked due word unless an unrelated sound has
				// stronger recent evidence. Never bring forward a scheduled word.
				if (due.Length > 0 && !related.Contains(due[0]) && SoundPriority(sound) <= WordPriority(due[0]))
					continue;
				var reviews = due.Where(related.Contains).Concat(observed.Where(id => !schedule.ContainsKey(id)))
					.Take(2).ToArray();
				var fresh = examples.Where(id => !seen.Contains(id)).ToArray();
				if (reviews.Length == 0 && fresh.Length == 0) continue;
				return Select(userId, today, difficulty, reviews, sound.Phoneme, fresh, related);
			}
		}

		// Word-only evidence cannot identify a sound. No due items gives a starter lesson.
		return Select(userId, today, difficulty, due.Take(2).ToArray(), null, [], []);
	}

	private static int Repeats(int days) => days >= 2 ? days : 0;

	private static DailyRecommendation Select(string userId, DateOnly today, string? difficulty,
		string[] reviews, string? phoneme, string[] fresh, HashSet<string> related)
	{
		// Pick the lesson and new example together. Repeated occurrences in one
		// passage never outrank two different target words.
		var passage = PracticeCatalog.Lessons
			.Where(p => difficulty is null || p.Difficulty == difficulty)
			.OrderByDescending(p => reviews.Count(p.DistinctWords.Contains) + (fresh.Any(p.DistinctWords.Contains) ? 1 : 0))
			.ThenByDescending(p => p.DistinctWords.Count(related.Contains))
			.ThenBy(p => p.Id).First();

		return new DailyRecommendation
		{
			UserId = userId, TargetLocale = Locale, PracticeDate = today, PassageId = passage.Id,
			Phoneme = phoneme, ReviewWordIds = reviews,
			NewWordId = fresh.FirstOrDefault(passage.DistinctWords.Contains) ?? fresh.FirstOrDefault()
		};
	}
}

using AccentSteps.Api.Data;

namespace AccentSteps.Api.Services;

public sealed record RecommendedWord(string WordId, string Word, string Kind,
	int PassageId, int ExampleWordIndex, bool Completed);

public sealed record RecommendedPassage(int Id, string Title, string Difficulty);

public sealed record DailyPractice(DateOnly PracticeDate, string TargetLocale, string? Phoneme,
	string Explanation, RecommendedWord[] Words, RecommendedPassage Passage)
{
	internal static DailyPractice From(DailyRecommendation set)
	{
		var lesson = PracticeCatalog.Lessons.Single(p => p.Id == set.PassageId);
		RecommendedWord Example(string id, string kind)
		{
			var source = lesson.DistinctWords.Contains(id) ? lesson :
				PracticeCatalog.Lessons.First(p => p.DistinctWords.Contains(id));
			var index = Array.IndexOf(source.WordIds, id);
			return new(id, source.Words[index], kind, source.Id, index, set.CompletedWordIds.Contains(id));
		}

		var words = set.ReviewWordIds.Select(id => Example(id, "review")).ToList();
		var reason = words.Count == 0 ? "" :
			$"Time to review {string.Join(" and ", words.Select(word => $"“{word.Word}”"))}.";
		if (set.NewWordId is { } newId)
		{
			var next = Example(newId, "new");
			reason += words.Count > 0 ? $" Try the same sound in “{next.Word}”." :
				$"Practise a sound due for review in a new word, “{next.Word}”.";
			words.Add(next);
		}
		if (words.Count == 0) reason = $"Start with “{lesson.Title}” and listen to the example.";

		return new(set.PracticeDate, set.TargetLocale, set.Phoneme, reason, [.. words],
			new(lesson.Id, lesson.Title, lesson.Difficulty));
	}
}

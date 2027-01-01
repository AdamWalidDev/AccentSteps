namespace AccentSteps.Api.Services;

// Ordered tokens point to the existing MP3 timings in passage.ts, including repeated
// words. The catalog test compares this index to every timed web example.
internal sealed class PracticeLesson(int id, string title, string difficulty, string words)
{
	public int Id { get; } = id;
	public string Title { get; } = title;
	public string Difficulty { get; } = difficulty;
	public string[] Words { get; } = words.Split(' ');
	public string[] WordIds { get; } = words.ToLowerInvariant().Split(' ');
	public HashSet<string> DistinctWords { get; } = words.ToLowerInvariant().Split(' ').ToHashSet();
}

internal static class PracticeCatalog
{
	public static readonly PracticeLesson[] Lessons =
	[
		new(1, "A rainy day", "Beginner",
			"It was a rainy day The streets were wet and the sky was gray People hurried to find shelter from the rain"),
		new(2, "The mountain hike", "Intermediate",
			"The trail was challenging but the view from the top was worth every step The sun broke through the clouds casting a golden glow over the landscape"),
		new(3, "The city at night", "Advanced",
			"The city lights flickered in the darkness The streets were alive with the sounds of traffic and the hum of life"),
		new(4, "Ordering coffee", "Beginner",
			"Good morning Could I get a large coffee with a little cream please And a blueberry muffin to go"),
		new(5, "Making an appointment", "Intermediate",
			"Hi I need to make an appointment for Thursday afternoon Do you have anything around three thirty I can come in earlier if that helps"),
		new(6, "Giving a work update", "Advanced",
			"We finished the first round of tests this morning The results look promising but two issues still need attention Our next step is to fix both before Friday's launch")
	];

	public static readonly HashSet<string> WordIds = Lessons.SelectMany(lesson => lesson.WordIds).ToHashSet();

	// Curated American English examples, in preference order. Match IPA directly:
	// "city" begins with /s/, and "this" and "three" have different initial sounds.
	private static readonly Dictionary<string, string[]> Examples = new()
	{
		["θ"] = ["thursday", "through", "three", "thirty", "worth", "both", "anything"],
		["ð"] = ["this", "that", "the"],
		["ɹ"] = ["rainy", "round", "rain", "three", "through", "cream", "gray", "streets", "trail", "traffic"],
		["l"] = ["little", "lights", "landscape", "life", "large", "look", "launch", "glow", "clouds"],
		["s"] = ["sun", "city", "sounds", "sky", "step", "tests", "streets", "still"],
		["k"] = ["coffee", "clouds", "cream", "can", "come", "could", "casting", "sky"],
		["f"] = ["first", "find", "finished", "fix", "flickered", "friday's", "for", "life"],
		["w"] = ["wet", "worth", "we", "with", "were", "was"],
		["t"] = ["trail", "tests", "top", "two", "traffic", "to", "attention"],
		["p"] = ["people", "please", "promising", "appointment", "step", "top"],
		["m"] = ["morning", "make", "muffin", "come", "cream", "hum"],
		["b"] = ["broke", "blueberry", "both", "before", "but"],
		["d"] = ["day", "darkness", "do", "need", "round", "find"],
		["h"] = ["hi", "have", "helps", "hurried", "hum"],
		["ɡ"] = ["good", "golden", "glow", "gray", "go", "get"],
		["j"] = ["you", "view"],
		["n"] = ["need", "next", "rain", "morning", "sun", "round"],
		["v"] = ["view", "every", "over", "alive", "have"],
		["z"] = ["sounds", "please", "clouds", "issues", "results", "is"],
		["ʃ"] = ["shelter", "finished", "attention", "issues"],
		["tʃ"] = ["challenging", "launch"],
		["dʒ"] = ["large", "challenging"],
		["ŋ"] = ["morning", "anything", "promising", "casting", "challenging"],
		["æ"] = ["landscape", "traffic", "that", "have", "challenging"],
		["ɛ"] = ["wet", "shelter", "step", "next", "tests", "helps", "get"],
		["ɪ"] = ["city", "little", "finished", "fix", "this", "if", "in"],
		["i"] = ["three", "streets", "need", "cream", "people", "please", "we"],
		["ɑ"] = ["top", "darkness", "promising", "large"],
		["ɔ"] = ["morning", "for", "before"],
		["ʌ"] = ["sun", "hum", "muffin", "come", "but"],
		["ə"] = ["around", "appointment", "attention", "alive"],
		["ɚ"] = ["shelter", "over", "earlier", "afternoon"],
		["ɝ"] = ["first", "thirty", "thursday", "worth", "earlier"],
		["u"] = ["through", "two", "view", "do", "you", "afternoon"],
		["ʊ"] = ["good", "look", "could"],
		["eɪ"] = ["rainy", "day", "make", "rain", "gray", "trail", "landscape"],
		["aɪ"] = ["sky", "lights", "life", "find", "alive", "hi", "friday's"],
		["oʊ"] = ["glow", "golden", "broke", "over", "go", "both"],
		["aʊ"] = ["round", "around", "clouds", "sounds"],
		["ɔɪ"] = ["appointment"]
	};

	public static string[] ExamplesFor(string phoneme) => Examples.GetValueOrDefault(phoneme, []);
}

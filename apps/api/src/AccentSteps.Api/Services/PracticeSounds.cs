namespace AccentSteps.Api.Services;

// The American English sounds supported by coachingSound.ts. These are assessed
// targets, not a transcription of what the learner actually pronounced.
internal static class PracticeSounds
{
	private static readonly HashSet<string> Supported = new(StringComparer.Ordinal)
	{
		"b", "d", "f", "ɡ", "h", "j", "k", "l", "m", "n", "p", "ɹ", "s", "t", "v", "w", "z",
		"θ", "ð", "ʃ", "ʒ", "tʃ", "dʒ", "ŋ", "æ", "ɛ", "ɪ", "i", "ɑ", "ɔ", "ʌ", "ə", "ɚ",
		"ɝ", "u", "ʊ", "eɪ", "aɪ", "oʊ", "aʊ", "ɔɪ"
	};

	public static string? Normalize(string? phoneme)
	{
		var sound = phoneme?.Trim().Replace("ː", "").Replace("\u0361", "");
		return sound switch
		{
			"r" => "ɹ",
			"g" => "ɡ",
			not null when Supported.Contains(sound) => sound,
			_ => null
		};
	}
}

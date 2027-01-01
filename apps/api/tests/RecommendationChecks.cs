#:sdk Microsoft.NET.Sdk.Web
#:project ../src/AccentSteps.Api/AccentSteps.Api.csproj
#:property PublishAot=false

using AccentSteps.Api.Data;
using AccentSteps.Api.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

var options = new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(
	Environment.GetEnvironmentVariable("CHECK_TEST_DATABASE") ?? throw new InvalidOperationException()).Options;
await using var db = new AppDbContext(options);
var today = new DateOnly(2028, 2, 29);
var learner = new IdentityUser();
var wordsOnly = new IdentityUser();
var soundsOnly = new IdentityUser();
var other = new IdentityUser();
db.Users.AddRange(learner, wordsOnly, soundsOnly, other);
db.WordProgress.Add(WordProgress.FromMiss(learner.Id, "en-GB", "rain", today.AddDays(-20)));
db.SoundProgress.Add(SoundProgress.FromMiss(learner.Id, "en-GB", "ɹ", today.AddDays(-20)));
await db.SaveChangesAsync();

static WordScore Score(string id, string? phoneme = null, double accuracy = 55) =>
	new(id, accuracy, "None", phoneme is null ? [] : [new(phoneme, 50)], 10, 170);

async Task Record(IdentityUser user, int days, params WordScore[] words)
{
	await using var context = new AppDbContext(options);
	await new WordAssessmentService(context).RecordAsync(user.Id, Guid.NewGuid(), today.AddDays(days),
		string.Join(' ', words.Select(w => w.Word)), new SpeechAssessment("", 70, words), default);
}

async Task<DailyPractice> Daily(IdentityUser user, int days = 0, string? level = null)
{
	// No speech or feedback provider is registered or needed.
	await using var context = new AppDbContext(options);
	return await new RecommendationService(context).GetDailyAsync(user.Id, today.AddDays(days), level, default);
}

static void Expect(DailyPractice set, string? sound, params string[] ids)
{
	if (set.Phoneme != sound || !set.Words.Select(w => w.WordId).SequenceEqual(ids))
		throw new Exception($"Expected /{sound}/ [{string.Join(", ", ids)}], got /{set.Phoneme}/ [{string.Join(", ", set.Words.Select(w => w.WordId))}].");
}

var first = await Daily(other);
Expect(first, null);
if (first.Passage.Id != 1 || first.Passage.Difficulty != "Beginner") throw new Exception("Missing starter lesson.");

// An old, unrelated miss loses to recurring /θ/ on different days. The two
// reviews plus an unfamiliar example can all be heard in lesson 5.
await Record(learner, -8, Score("rain", "ɹ"));
await Record(learner, -4, Score("three", "θ"));
await Record(learner, -1, Score("three", "θ"), Score("thirty", "θ"));
var sets = await Task.WhenAll(Daily(learner), Daily(learner), Daily(learner));
foreach (var set in sets)
{
	Expect(set, "θ", "three", "thirty", "thursday");
	if (set.Passage.Id != 5 || set.Words[2] is not { Word: "Thursday", Kind: "new" } ||
		set.Words.Any(w => w.PassageId != 5 || w.Completed)) throw new Exception("Incorrect practice set.");
}
if (await db.DailyRecommendations.CountAsync(row => row.UserId == learner.Id) != 1)
	throw new Exception("Concurrent readers generated multiple daily sets.");

await Record(learner, 0, Score("three", null, 94), Score("thirty", null, 92));
var again = await Daily(learner, level: "Advanced");
Expect(again, "θ", "three", "thirty", "thursday");
if (!again.Words[0].Completed || !again.Words[1].Completed || again.Words[2].Completed || again.Passage.Id != 5)
	throw new Exception("Assessment progress or frozen selection was lost.");

await using (var context = new AppDbContext(options))
{
	if (!await new RecommendationService(context).CompleteAsync(learner.Id, today, "thursday", default))
		throw new Exception("Could not complete local practice.");
}
var next = await Daily(learner, 1);
if (next.Words.Any(w => w.WordId is "three" or "thirty" or "thursday") || next.PracticeDate == again.PracticeDate)
	throw new Exception("An early review or completed new word was picked again.");

// Count distinct recent dates, then overdue time and ordinal word ID. Avoid
// inferring any shared sound from spelling when phonemes are unavailable.
await Record(wordsOnly, -50, Score("rain"));
await Record(wordsOnly, -40, Score("rain"));
await Record(wordsOnly, -10, Score("day"), Score("three"));
await Record(wordsOnly, -10, Score("three"));
await Record(wordsOnly, -8, Score("rain"));
await Record(wordsOnly, -3, Score("thirty"));
await Record(wordsOnly, -1, Score("thirty"));
var simple = await Daily(wordsOnly);
Expect(simple, null, "thirty", "day");
if (simple.Words.Any(w => w.Kind != "review")) throw new Exception("Guessed a sound or new word.");

// Word scores passed, but the assessed sound itself is due. Keep /ð/ separate
// from /θ/ and never tag a previously assessed word as new.
await Record(soundsOnly, -2, Score("this", "ð", 98), Score("that", null, 90));
var sound = await Daily(soundsOnly, level: "Advanced");
Expect(sound, "ð", "this", "the");
if (sound.Passage.Id != 6 || sound.Words[1].Kind != "new") throw new Exception("Unexpected sound-only review.");
await Record(soundsOnly, 0, Score("the", null, 90));
Expect(await Daily(soundsOnly, 1), "ð", "this");

// A first check today should not be due until tomorrow. A completed check in
// another account must not alter an already delivered starter lesson.
await Record(other, 0, Score("city", "s"));
Expect(await Daily(other), null);
Expect(await Daily(other, 1, "Advanced"), "s", "city", "sounds");
if (await db.DailyRecordingUsages.AnyAsync() || await db.DailyFeedbackUsages.AnyAsync())
	throw new Exception("Recommendations used paid allowances.");

// Exercise every distinct example through the same response mapper as a saved set.
var catalog = System.Text.Json.JsonSerializer.Deserialize<Lesson[]>(
	Environment.GetEnvironmentVariable("TIMED_LESSONS") ?? throw new InvalidOperationException())!;
foreach (var lesson in catalog)
{
	var date = today.AddDays(-100 - lesson.Id);
	var ids = lesson.Words.Select(w => w.ToLowerInvariant()).Distinct().ToArray();
	db.DailyRecommendations.Add(new DailyRecommendation
	{
		UserId = other.Id, TargetLocale = "en-US", PracticeDate = date,
		PassageId = lesson.Id, ReviewWordIds = ids
	});
	await db.SaveChangesAsync();
	var saved = await Daily(other, -100 - lesson.Id);
	if (saved.Passage.Title != lesson.Title || saved.Passage.Difficulty != lesson.Difficulty ||
		saved.Words.Any(w => w.PassageId != lesson.Id || lesson.Words[w.ExampleWordIndex] != w.Word ||
			w.Word.ToLowerInvariant() != w.WordId))
		throw new Exception($"Recommendation index for lesson {lesson.Id} differs from passage.ts.");
}

record Lesson(int Id, string Title, string Difficulty, string[] Words);

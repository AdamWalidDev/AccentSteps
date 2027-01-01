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
var learner = new IdentityUser();
var other = new IdentityUser();
var start = new DateOnly(2028, 2, 28);
db.Users.AddRange(learner, other);
db.SoundProgress.Add(SoundProgress.FromMiss(learner.Id, "en-GB", "θ", start.AddDays(-1)));
await db.SaveChangesAsync();
db.ChangeTracker.Clear();

static WordScore Word(string word, double accuracy, params PhonemeScore[] sounds) =>
	new(word, accuracy, "None", sounds, 10, 180);

async Task Record(string user, Guid take, int days, params WordScore[] words)
{
	await using var context = new AppDbContext(options);
	await new WordAssessmentService(context).RecordAsync(user, take, start.AddDays(days),
		"Three thirty Thursday through this rain go day sky city challenging Friday's.",
		new SpeechAssessment("Ignored", 80, words), default);
}

var sounds = db.SoundProgress.AsNoTracking().Where(row => row.UserId == learner.Id && row.TargetLocale == "en-US");
var evidence = db.SoundAssessments.AsNoTracking().Where(row => row.UserId == learner.Id);
async Task Expect(int stage, int missedDays, int lastMiss, int? next)
{
	var th = await sounds.SingleAsync(row => row.Phoneme == "θ");
	if (th.ReviewStage != stage || th.MissedDays != missedDays || th.LastMissedOn != start.AddDays(lastMiss) ||
		th.NextReviewDate != (next.HasValue ? start.AddDays(next.Value) : null))
		throw new Exception($"Unexpected soft th schedule at stage {stage}, expected {missedDays} missed days.");
}

await Record(learner.Id, Guid.NewGuid(), 0, Word("three", 43), Word("day", 50,
	new PhonemeScore("", 45), new PhonemeScore("unknown", 40), new PhonemeScore("d", double.NaN),
	new PhonemeScore("eɪ", 105), new PhonemeScore("t", -1)),
	Word("through", 42, new PhonemeScore("θ", 32)) with { StartMs = null },
	Word("clouds", 41, new PhonemeScore("k", 40)));
if (await evidence.AnyAsync() || await sounds.AnyAsync() || await db.WordProgress.CountAsync() != 2)
	throw new Exception("Invalid, missing or unmatched sounds must not be inferred from word scores.");

var first = Guid.NewGuid();
await Record(learner.Id, first, 0,
	Word("THREE", 94, new PhonemeScore(" θ ", 79.9), new PhonemeScore("r", 80), new PhonemeScore("iː", 98)),
	Word("thirty", 92, new PhonemeScore("θ", 61), new PhonemeScore("i", 84)),
	Word("this", 63, new PhonemeScore("ð", 94)),
	Word("challenging", 90, new PhonemeScore("t\u0361ʃ", 91), new PhonemeScore("dʒ", 98)));
await Expect(0, 1, 0, 1);
var three = await db.WordAssessments.AsNoTracking().Include(row => row.Sounds)
	.SingleAsync(row => row.TakeId == first && row.WordId == "three");
if (!three.Passed || three.Sounds.Count != 3 || !three.Sounds.Any(s => s is { Phoneme: "θ", Passed: false }) ||
	!three.Sounds.Any(s => s is { Phoneme: "ɹ", Passed: true }) || !three.Sounds.Any(s => s.Phoneme == "i") ||
	!await evidence.AnyAsync(row => row.Phoneme == "tʃ") || !await evidence.AnyAsync(row => row.Phoneme == "ð" && row.Passed) ||
	await evidence.CountAsync(row => row.Phoneme == "θ" && !row.Passed) != 2 || await sounds.CountAsync() != 1)
	throw new Exception("Expected separate per-word IPA outcomes and one independent sound schedule.");

var miss = Word("through", 94, new PhonemeScore("θ", 40));
var pass = Word("three", 60, new PhonemeScore("θ", 80));
await Record(learner.Id, Guid.NewGuid(), 0, miss);
await Record(learner.Id, first, 1, pass); // Already assessed.
await Expect(0, 1, 0, 1);
await Record(learner.Id, Guid.NewGuid(), 1, pass, miss); // Conflicting evidence across words.
await Record(learner.Id, Guid.NewGuid(), 1, pass, pass with { Phonemes = [new("θ", 53)] });
await Expect(0, 1, 0, 1);

var retry = Guid.NewGuid();
await Task.WhenAll(Record(learner.Id, retry, 1, miss), Record(learner.Id, retry, 1, miss),
	Record(learner.Id, Guid.NewGuid(), 1, miss), Record(other.Id, retry, 1, miss));
await Expect(0, 2, 1, 2);
if (await evidence.CountAsync(row => row.TakeId == retry) != 1 ||
	(await db.SoundProgress.SingleAsync(row => row.TargetLocale == "en-GB")).LastAssessedOn != start.AddDays(-1) ||
	(await db.SoundProgress.SingleAsync(row => row.UserId == other.Id)).MissedDays != 1)
	throw new Exception("Duplicate takes, learners or accents affected each other.");

await Record(learner.Id, Guid.NewGuid(), 2, pass);
await Record(learner.Id, Guid.NewGuid(), 2, pass);
await Record(learner.Id, Guid.NewGuid(), 1, miss);
await Expect(1, 2, 1, 5);
if ((await db.WordProgress.SingleAsync(row => row.WordId == "three")).ReviewStage != 0)
	throw new Exception("A successful sound advanced an unsuccessful word.");
await Record(learner.Id, Guid.NewGuid(), 5, pass);
await Expect(2, 2, 1, 12);
await Record(learner.Id, Guid.NewGuid(), 12, pass);
await Expect(3, 2, 1, 26);
await Record(learner.Id, Guid.NewGuid(), 26, pass);
await Expect(4, 2, 1, null);
await Record(learner.Id, Guid.NewGuid(), 27, miss);
await Expect(0, 1, 27, 28);

await db.Users.Where(row => row.Id == learner.Id).ExecuteDeleteAsync();
if (await evidence.AnyAsync() || await db.SoundProgress.AnyAsync(row => row.UserId == learner.Id) ||
	await db.SoundAssessments.CountAsync(row => row.UserId == other.Id) != 1)
	throw new Exception("Account deletion must remove only that account's sound data.");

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
var day = new DateOnly(2028, 2, 28);
db.Users.AddRange(learner, other);
db.WordProgress.Add(WordProgress.FromMiss(learner.Id, "en-GB", "three", day.AddDays(-1)));
await db.SaveChangesAsync();
db.ChangeTracker.Clear();

static WordScore Score(string word, double accuracy, string error = "None") =>
	new(word, accuracy, error, [], 10, 170);

async Task Record(string user, Guid id, int days, string passage, params WordScore[] words)
{
	// Model separate signed-in requests, including concurrent submissions.
	await using var context = new AppDbContext(options);
	await new WordAssessmentService(context).RecordAsync(user, id, day.AddDays(days), passage,
		new SpeechAssessment("Untrusted transcript", 78, words), default);
}

var take = Guid.NewGuid();
await Record(learner.Id, take, 0,
	"Three, three! Thirty Thursday rain day sun sky city top Friday's privateword.",
	Score("THREE", 79.9, "Mispronunciation"), Score("three", 60), Score("thirty", 80),
	Score("Thursday", 94), Score("Thursday", 52), Score("rain", 42, "Insertion"),
	Score("day", 0, "Omission"), Score("sun", double.NaN), Score("sky", 101),
	Score("city", 42) with { StartMs = null }, Score("top", 55) with { DurationMs = 0 },
	Score("Friday’s", 94), Score("privateword", 42), Score("clouds", 38));

var results = await db.WordAssessments.Where(row => row.UserId == learner.Id).ToDictionaryAsync(row => row.WordId);
if (results.Count != 3 || results["three"].Passed || !results["thirty"].Passed || !results["friday's"].Passed ||
	results.Values.Any(row => row.TakeId != take || row.AssessedOn != day || row.TargetLocale != "en-US"))
	throw new Exception("Expected only unambiguous timed catalog words, including words without phonemes.");
var progress = db.WordProgress.AsNoTracking().Where(row => row.UserId == learner.Id && row.TargetLocale == "en-US");
if (await progress.SingleAsync() is not { WordId: "three", ReviewStage: 0 } first || first.NextReviewDate != day.AddDays(1))
	throw new Exception("Only a confirmed miss starts a schedule.");

// Even if the receipt has expired, replaying an assessment cannot add new words or advance the schedule.
await Record(learner.Id, take, 1, "three sky", Score("three", 98), Score("sky", 70));
if (await db.WordAssessments.CountAsync() != 3 || (await progress.SingleAsync()).ReviewStage != 0)
	throw new Exception("The same take changed the learner's history.");

var review = Guid.NewGuid();
await Task.WhenAll(
	Record(learner.Id, review, 1, "three", Score("three", 90)),
	Record(learner.Id, review, 1, "three", Score("three", 90)),
	Record(learner.Id, Guid.NewGuid(), 1, "three", Score("three", 91)),
	Record(other.Id, review, 1, "three", Score("three", 50)));
var after = await progress.SingleAsync();
if (after.ReviewStage != 1 || after.NextReviewDate != day.AddDays(4) ||
	await db.WordAssessments.CountAsync(row => row.UserId == learner.Id && row.WordId == "three") != 3 ||
	(await db.WordProgress.SingleAsync(row => row.TargetLocale == "en-GB")).ReviewStage != 0 ||
	(await db.WordProgress.SingleAsync(row => row.UserId == other.Id)).ReviewStage != 0)
	throw new Exception("Concurrent reviews must advance once and stay separate by account and accent.");

await Record(learner.Id, Guid.NewGuid(), 2, "three", Score("three", 60));
if ((await progress.SingleAsync()).NextReviewDate != day.AddDays(3))
	throw new Exception("A new miss did not reset the schedule.");

var words = (Environment.GetEnvironmentVariable("CATALOG_WORDS") ?? throw new InvalidOperationException()).Split(' ');
var catalogTake = Guid.NewGuid();
await Record(learner.Id, catalogTake, 3, string.Join(" ", words), words.Select(word => Score(word, 84)).ToArray());
if (await db.WordAssessments.CountAsync(row => row.TakeId == catalogTake) != words.Length)
	throw new Exception("The server catalog is missing words from passage.ts.");

await db.Users.Where(row => row.Id == learner.Id).ExecuteDeleteAsync();
if (await db.WordAssessments.AnyAsync(row => row.UserId == learner.Id) ||
	await db.WordAssessments.CountAsync(row => row.UserId == other.Id) != 1)
	throw new Exception("Deleting a learner must remove only their history.");

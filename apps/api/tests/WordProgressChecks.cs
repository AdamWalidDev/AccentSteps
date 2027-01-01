#:sdk Microsoft.NET.Sdk.Web
#:project ../src/AccentSteps.Api/AccentSteps.Api.csproj
#:property PublishAot=false

using AccentSteps.Api.Data;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;

var options = new DbContextOptionsBuilder<AppDbContext>().UseNpgsql(
	Environment.GetEnvironmentVariable("CHECK_TEST_DATABASE") ?? throw new InvalidOperationException()).Options;
await using var db = new AppDbContext(options);
var learner = new IdentityUser();
var other = new IdentityUser();
var start = new DateOnly(2028, 2, 28);
db.Users.AddRange(learner, other);
db.WordProgress.AddRange(
	WordProgress.FromMiss(learner.Id, "en-US", "three", start),
	WordProgress.FromMiss(learner.Id, "en-US", "thirty", start),
	WordProgress.FromMiss(learner.Id, "en-GB", "three", start),
	WordProgress.FromMiss(other.Id, "en-US", "three", start));
await db.SaveChangesAsync();
db.ChangeTracker.Clear();

var progress = await db.WordProgress.FindAsync(learner.Id, "en-US", "three")
	?? throw new Exception("Missing word after reload.");

void Expect(int stage, int assessed, int? advanced, int? due)
{
	if (progress.ReviewStage != stage || progress.LastAssessedOn != start.AddDays(assessed) ||
		progress.LastAdvancedOn != (advanced.HasValue ? start.AddDays(advanced.Value) : null) ||
		progress.NextReviewDate != (due.HasValue ? start.AddDays(due.Value) : null))
		throw new Exception($"Unexpected schedule at stage {stage} on day {assessed}.");
}

Expect(0, 0, null, 1);
progress.RecordSuccess(start);
Expect(0, 0, null, 1);
progress.RecordSuccess(start.AddDays(1));
progress.RecordSuccess(start.AddDays(1));
Expect(1, 1, 1, 4);
progress.RecordSuccess(start.AddDays(2));
Expect(1, 2, 1, 4);
progress.RecordSuccess(start.AddDays(5)); // Late review starts a fresh seven-day interval.
Expect(2, 5, 5, 12);
progress.RecordMiss(start.AddDays(4)); // An older result must not undo newer work.
Expect(2, 5, 5, 12);
progress.RecordSuccess(start.AddDays(12));
Expect(3, 12, 12, 26);
progress.RecordSuccess(start.AddDays(26));
await db.SaveChangesAsync();
await db.Entry(progress).ReloadAsync();
Expect(4, 26, 26, null);

var today = start.AddDays(27);
var dueWords = await db.WordProgress
	.Where(row => row.UserId == learner.Id && row.TargetLocale == "en-US" && row.NextReviewDate <= today)
	.Select(row => row.WordId).ToListAsync();
if (dueWords is not ["thirty"]) throw new Exception("Due words leaked across learners, accents or retired rows.");

progress.RecordMiss(today);
progress.RecordSuccess(today);
Expect(0, 27, 26, 28);
await db.SaveChangesAsync();

await using var stale = new AppDbContext(options);
var previous = await stale.WordProgress.FindAsync(learner.Id, "en-US", "three");
progress.RecordSuccess(start.AddDays(28));
progress.RecordMiss(start.AddDays(28));
progress.RecordSuccess(start.AddDays(28));
Expect(0, 28, 28, 29);
await db.SaveChangesAsync();
previous!.RecordSuccess(start.AddDays(28));
try
{
	await stale.SaveChangesAsync();
	throw new Exception("A stale writer overwrote a newer assessment.");
}
catch (DbUpdateConcurrencyException) { }

try
{
	await db.WordProgress.Where(row => row.UserId == learner.Id)
		.ExecuteUpdateAsync(setters => setters.SetProperty(row => row.ReviewStage, 4));
	throw new Exception("A retired word kept its due date.");
}
catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.CheckViolation) { }

await db.Users.Where(row => row.Id == learner.Id).ExecuteDeleteAsync();
if (await db.WordProgress.AnyAsync(row => row.UserId == learner.Id) ||
	await db.WordProgress.CountAsync(row => row.UserId == other.Id) != 1)
	throw new Exception("Removing a learner must remove only their progress.");

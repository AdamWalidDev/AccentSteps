#:sdk Microsoft.NET.Sdk.Web
#:project ../src/AccentSteps.Api/AccentSteps.Api.csproj
#:property PublishAot=false

using System.Text.Json;
using AccentSteps.Api.Data;
using AccentSteps.Api.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

// Run from recordings.test.mjs against its disposable database. Use a controllable
// assessment instead of a real paid call so a disconnect can be placed precisely.
var builder = WebApplication.CreateBuilder();
builder.Services.AddDbContext<AppDbContext>(o => o.UseNpgsql(
	Environment.GetEnvironmentVariable("CHECK_TEST_DATABASE") ?? throw new InvalidOperationException()));
builder.Services.AddMemoryCache();
builder.Services.AddScoped<RecordingLimitService>();
builder.Services.AddScoped<WordAssessmentService>();
builder.Services.AddScoped<RecordingCheckService>();
await using var app = builder.Build();
using var scope = app.Services.CreateScope();
var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
var checks = scope.ServiceProvider.GetRequiredService<RecordingCheckService>();
var user = new IdentityUser();
db.Users.Add(user);
await db.SaveChangesAsync();

using var client = new CancellationTokenSource();
var id = Guid.NewGuid();
// Choose a local day different from UTC to exercise both sides of midnight.
var now = DateTime.UtcNow;
var offset = now.Hour < 12 ? -720 : 840;
var localDate = DateOnly.FromDateTime(now.AddMinutes(offset));
var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
var finish = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
var calls = 0;
async Task<SpeechAssessment?> Assess(CancellationToken token)
{
	calls++;
	started.TrySetResult();
	await finish.Task.WaitAsync(token);
	return new SpeechAssessment("Rain three", 82, [
		new WordScore("Rain", 92, "None", [], 10, 170),
		new WordScore("three", 72, "None", [new("θ", 51), new("ɹ", 95)], 185, 210)]);
}

Task<IResult> Submit(CancellationToken token, bool retry = false) =>
	checks.SubmitAsync(user.Id, false, id, retry, Guid.NewGuid().ToString(),
		new FormFile(new MemoryStream([1, 2, 3]), 0, 3, "audio", "take"), "Rain three.", Assess, token, offset);

var initial = Submit(client.Token);
await started.Task.WaitAsync(TimeSpan.FromSeconds(10));
client.Cancel();
if (await checks.RecoverAsync(user.Id, id, default) is not IStatusCodeHttpResult { StatusCode: 202 } ||
	await Submit(default) is not IStatusCodeHttpResult { StatusCode: 202 })
	throw new Exception("Concurrent requests must see the pending assessment.");
finish.SetResult();

static string Body(IResult result) => JsonSerializer.Serialize(((IValueHttpResult)result).Value, JsonSerializerOptions.Web);
var expected = Body(await initial);
using var response = JsonDocument.Parse(expected);
var word = response.RootElement.GetProperty("assessment").GetProperty("words")[0];
if (word.GetProperty("accuracy").GetInt32() != 92 || word.GetProperty("startMs").GetInt32() != 10)
	throw new Exception("Disconnecting cancelled the assessment.");
if (Body(await checks.RecoverAsync(user.Id, id, default)) != expected ||
	Body(await Submit(default)) != expected || Body(await Submit(default, retry: true)) != expected)
	throw new Exception("A replay changed the completed result.");
// Allowance reservations use SQL, so query the current count rather than a tracked entity.
Task<int> CheckCount() => db.DailyRecordingUsages.SumAsync(row => row.RecordingCount);
if (calls != 1 || await CheckCount() != 1)
	throw new Exception("A replay used another check or called the speech provider.");

db.ChangeTracker.Clear();
if (await db.SoundAssessments.CountAsync(row => row.TakeId == id && row.WordId == "three") != 2 ||
	await db.SoundProgress.SingleAsync() is not { Phoneme: "θ", MissedDays: 1 } sound ||
	sound.NextReviewDate != localDate.AddDays(1))
	throw new Exception("Recovery must preserve the original sound outcomes and schedule.");
if (await db.WordAssessments.CountAsync(row => row.TakeId == id && row.AssessedOn == localDate) != 2 ||
	await db.WordProgress.SingleAsync() is not { WordId: "three" } progress ||
	progress.NextReviewDate != localDate.AddDays(1))
	throw new Exception("The scored check did not update word history and tomorrow's schedule exactly once.");

// Simulate receipt and result expiry. Stored word outcomes must not authorize another paid check.
await db.RecordingChecks.ExecuteDeleteAsync();
scope.ServiceProvider.GetRequiredService<IMemoryCache>().Remove((user.Id, id));
if (await checks.RecoverAsync(user.Id, id, default) is not IStatusCodeHttpResult { StatusCode: 410 } ||
	await Submit(default) is not IStatusCodeHttpResult { StatusCode: 410 } ||
	calls != 1 || await CheckCount() != 1)
	throw new Exception("A previously assessed take reached the provider after receipt expiry.");

// A provider failure followed by a successful retry uses the original date and one allowance.
var retryId = Guid.NewGuid();
var attempts = 0;
Task<SpeechAssessment?> RetryAssessment(CancellationToken token)
{
	attempts++;
	if (attempts == 1) throw new InvalidOperationException("Simulated provider failure");
	return Task.FromResult<SpeechAssessment?>(new SpeechAssessment("thirty", 71,
		[new WordScore("thirty", 71, "None", [], 10, 170)]));
}

Task<IResult> Retry(bool retry) =>
	checks.SubmitAsync(user.Id, false, retryId, retry, Guid.NewGuid().ToString(),
		new FormFile(new MemoryStream([4, 5]), 0, 2, "audio", "take"), "thirty", RetryAssessment,
		default, retry ? 0 : offset);

await Retry(false);
if (await db.WordAssessments.AnyAsync(row => row.TakeId == retryId))
	throw new Exception("A provider failure created word history.");
await Retry(true);
await Retry(true);
if (attempts != 2 || await CheckCount() != 2)
	throw new Exception("A successful provider retry consumed an extra check.");
if ((await db.WordAssessments.SingleAsync(row => row.TakeId == retryId)).AssessedOn != localDate ||
	(await db.WordProgress.SingleAsync(row => row.WordId == "thirty")).NextReviewDate != localDate.AddDays(1))
	throw new Exception("A successful provider retry changed the review day.");

// Force a schedule write failure in this disposable database. Word history must roll back,
// and the cached scored result must remain available without a second trip to speech.
await db.Database.ExecuteSqlRawAsync("""
	ALTER TABLE "WordProgress" ADD CONSTRAINT "TestRejectSky" CHECK ("WordId" <> 'sky')
	""");
var failedId = Guid.NewGuid();
var paidCalls = 0;
Task<SpeechAssessment?> SuccessfulAssessment(CancellationToken token)
{
	paidCalls++;
	return Task.FromResult<SpeechAssessment?>(new SpeechAssessment("sky", 66,
		[new WordScore("sky", 66, "None", [new("s", 45)], 10, 170)]));
}
Task<IResult> WithStorageFailure(bool retry) =>
	checks.SubmitAsync(user.Id, false, failedId, retry, Guid.NewGuid().ToString(),
		new FormFile(new MemoryStream([6, 7]), 0, 2, "audio", "take"), "sky", SuccessfulAssessment, default);

var scored = Body(await WithStorageFailure(false));
using var payload = JsonDocument.Parse(scored);
if (payload.RootElement.GetProperty("assessment").ValueKind != JsonValueKind.Object ||
	payload.RootElement.GetProperty("canRetry").GetBoolean() ||
	Body(await WithStorageFailure(true)) != scored || paidCalls != 1 ||
	await db.SoundAssessments.AnyAsync(row => row.TakeId == failedId) ||
	await db.SoundProgress.AnyAsync(row => row.Phoneme == "s") ||
	await db.WordAssessments.AnyAsync(row => row.TakeId == failedId) ||
	await db.WordProgress.AnyAsync(row => row.WordId == "sky"))
	throw new Exception("A storage error left partial progress or invalidated a scored check.");

#:sdk Microsoft.NET.Sdk.Web
#:project ../src/AccentSteps.Api/AccentSteps.Api.csproj
#:property PublishAot=false

using System.Text.Json;
using AccentSteps.Api.Data;
using AccentSteps.Api.Services;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

// Run from recordings.test.mjs against its disposable database. Use a controllable
// assessment instead of a real paid call so a disconnect can be placed precisely.
var builder = WebApplication.CreateBuilder();
builder.Services.AddDbContext<AppDbContext>(o => o.UseNpgsql(
	Environment.GetEnvironmentVariable("CHECK_TEST_DATABASE") ?? throw new InvalidOperationException()));
builder.Services.AddMemoryCache();
builder.Services.AddScoped<RecordingLimitService>();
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
var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
var finish = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
var calls = 0;
async Task<SpeechAssessment?> Assess(CancellationToken token)
{
	calls++;
	started.TrySetResult();
	await finish.Task.WaitAsync(token);
	return new SpeechAssessment("Rain", 92, [new WordScore("Rain", 92, "None", [], 10, 170)]);
}

Task<IResult> Submit(CancellationToken token, bool retry = false) =>
	checks.SubmitAsync(user.Id, false, id, retry, Guid.NewGuid().ToString(),
		new FormFile(new MemoryStream([1, 2, 3]), 0, 3, "audio", "take"), "Rain", Assess, token);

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
if (calls != 1 || (await db.DailyRecordingUsages.SingleAsync()).RecordingCount != 1)
	throw new Exception("A replay used another check or called the speech provider.");

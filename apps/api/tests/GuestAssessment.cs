#:sdk Microsoft.NET.Sdk.Web
#:project ../src/AccentSteps.Api/AccentSteps.Api.csproj
#:property PublishAot=false

using System.Text.Json;
using AccentSteps.Api.Data;
using AccentSteps.Api.Services;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder();
builder.Services.AddDbContext<AppDbContext>(o => o.UseNpgsql(
	Environment.GetEnvironmentVariable("CHECK_TEST_DATABASE") ?? throw new InvalidOperationException()));
builder.Services.AddDataProtection();
builder.Services.AddScoped<GuestTrialService>();
await using var app = builder.Build();
using var scope = app.Services.CreateScope();
var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
var trials = scope.ServiceProvider.GetRequiredService<GuestTrialService>();
var id = Guid.NewGuid();
var calls = 0;
using var connection = new CancellationTokenSource();

async Task<SpeechAssessment?> Assess(string sample, CancellationToken token)
{
	calls++;
	if (sample != Environment.GetEnvironmentVariable("GUEST_SAMPLE"))
		throw new Exception("Reference text no longer matches the web sample.");
	connection.Cancel();
	token.ThrowIfCancellationRequested();
	// A separate connection must already see the committed reservation.
	using var other = app.Services.CreateScope();
	var reserved = await other.ServiceProvider.GetRequiredService<AppDbContext>().GuestTrials.SingleAsync(token);
	if (reserved.GuestId != id || reserved.Completed) throw new Exception("Reservation missing or already completed.");
	return new SpeechAssessment("Rain", 92, [new WordScore("Rain", 92, "None", [], 10, 170)]);
}

var result = await trials.SubmitAsync(id, Assess, connection.Token);
var data = JsonSerializer.SerializeToElement(((IValueHttpResult)result).Value, JsonSerializerOptions.Web);
if (data.GetProperty("assessment").GetProperty("words")[0].GetProperty("accuracy").GetInt32() != 92)
	throw new Exception("Expected a word score after disconnect.");
if (await trials.SubmitAsync(id, Assess, default) is not IStatusCodeHttpResult { StatusCode: 409 } ||
	calls != 1 || !await db.GuestTrials.AnyAsync(row => row.GuestId == id && row.Completed))
	throw new Exception("A guest result was lost or a replay reached the provider.");

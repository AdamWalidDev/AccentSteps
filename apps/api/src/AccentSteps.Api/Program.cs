using AccentSteps.Api.Endpoints;
using AccentSteps.Api.Services;
using Microsoft.AspNetCore.Antiforgery;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddOpenApi();
builder.Services.AddAntiforgery();

builder.Services.AddSingleton<AudioConverter>();
builder.Services.AddScoped<SpeechRecognitionService>();
builder.Services.AddScoped<FeedbackService>();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
	app.MapOpenApi();
}

app.UseHttpsRedirection();
app.UseAntiforgery();

app.MapGet("/antiforgery-token", (IAntiforgery antiforgery, HttpContext context) =>
{
	var tokens = antiforgery.GetAndStoreTokens(context);
	return Results.Ok(new { token = tokens.RequestToken });
});

app.MapRecordingsEndpoints();
app.MapFeedbackEndpoints();

app.Run();

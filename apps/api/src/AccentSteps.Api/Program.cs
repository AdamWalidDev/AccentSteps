using AccentSteps.Api.Data;
using AccentSteps.Api.Endpoints;
using AccentSteps.Api.Services;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddOpenApi();
builder.Services.AddHealthChecks();
builder.Services.AddAntiforgery();

builder.Services.AddSingleton<AudioConverter>();
builder.Services.AddScoped<SpeechRecognitionService>();
builder.Services.AddScoped<FeedbackService>();
builder.Services.AddScoped<FeedbackLimitService>();
builder.Services.AddScoped<RecordingLimitService>();

builder.Services.AddDbContext<AppDbContext>(options =>
	options.UseNpgsql(
		builder.Configuration.GetConnectionString("DefaultConnection")
		?? throw new InvalidOperationException("Database connection string is missing.")));

builder.Services.AddIdentity<IdentityUser, IdentityRole>(options =>
{
	options.User.RequireUniqueEmail = true;
})
.AddEntityFrameworkStores<AppDbContext>()
.AddDefaultTokenProviders();

builder.Services.AddAuthorization(options =>
{
	options.AddPolicy("BetaAccess", policy =>
		policy.RequireAuthenticatedUser()
			  .RequireRole("Admin", "BetaTester"));

	options.AddPolicy("AdminOnly", policy =>
		policy.RequireAuthenticatedUser()
			  .RequireRole("Admin"));
});

var app = builder.Build();

if (args.Contains("seed-roles"))
{
	using var scope = app.Services.CreateScope();
	var roleManager = scope.ServiceProvider
		.GetRequiredService<RoleManager<IdentityRole>>();

	string[] roles = ["Admin", "BetaTester"];

	foreach (var role in roles)
	{
		if (!await roleManager.RoleExistsAsync(role))
		{
			var result = await roleManager.CreateAsync(new IdentityRole(role));

			if (!result.Succeeded)
			{
				var errors = string.Join(", ", result.Errors.Select(e => e.Description));
				throw new InvalidOperationException($"Failed to create role '{role}': {errors}");
			}

			Console.WriteLine($"Role '{role}' created successfully.");
		}
	}

	return;
}

if (args.Contains("seed-admin"))
{
	if (!app.Environment.IsDevelopment() || !Console.IsInputRedirected)
		throw new InvalidOperationException("Run locally with redirected input.");

	using var scope = app.Services.CreateScope();

	var userManager = scope.ServiceProvider
		.GetRequiredService<UserManager<IdentityUser>>();

	var db = scope.ServiceProvider
		.GetRequiredService<AppDbContext>();

	var admins = await userManager.GetUsersInRoleAsync("Admin");

	if (admins.Count > 0)
	{
		Console.WriteLine("An Admin already exists.");
		return;
	}

	var email = Console.ReadLine()?.Trim();
	var password = Console.ReadLine();

	if (string.IsNullOrWhiteSpace(email) ||
		string.IsNullOrWhiteSpace(password))
		throw new InvalidOperationException("Email and password are required.");

	var admin = new IdentityUser
	{
		UserName = email,
		Email = email
	};

	await using var transaction = await db.Database.BeginTransactionAsync();

	var result = await userManager.CreateAsync(admin, password);

	if (result.Succeeded)
		result = await userManager.AddToRoleAsync(admin, "Admin");

	if (!result.Succeeded)
		throw new InvalidOperationException(
			string.Join(", ", result.Errors.Select(e => e.Description)));

	await transaction.CommitAsync();

	Console.WriteLine("Admin account created successfully.");
	return;
}

if (app.Environment.IsDevelopment())
{
	app.MapOpenApi();
}

app.UseHttpsRedirection();

app.UseAuthentication();
app.UseAuthorization();
app.UseAntiforgery();

app.MapGet("/antiforgery-token", (IAntiforgery antiforgery, HttpContext context) =>
{
	var tokens = antiforgery.GetAndStoreTokens(context);
	return Results.Ok(new { token = tokens.RequestToken });
});

app.MapAuthEndpoints();
app.MapAdminEndpoints();
app.MapRecordingsEndpoints();
app.MapFeedbackEndpoints();

app.MapHealthChecks("/health");

app.Run();

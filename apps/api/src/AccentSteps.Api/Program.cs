using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography.X509Certificates;
using AccentSteps.Api.Data;
using AccentSteps.Api.Endpoints;
using AccentSteps.Api.Services;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddOpenApi();
builder.Services.AddHealthChecks();

var cookieSecurePolicy = builder.Environment.IsDevelopment()
	? CookieSecurePolicy.SameAsRequest
	: CookieSecurePolicy.Always;

builder.Services.AddAntiforgery(options =>
{
	options.Cookie.HttpOnly = true;
	options.Cookie.SameSite = SameSiteMode.Strict;
	options.Cookie.SecurePolicy = cookieSecurePolicy;
});

builder.Services.AddSingleton<AudioConverter>();
builder.Services.AddScoped<SpeechRecognitionService>();
builder.Services.AddScoped<FeedbackService>();
builder.Services.AddScoped<FeedbackLimitService>();
builder.Services.AddScoped<RecordingLimitService>();

builder.Services.AddDbContext<AppDbContext>(options =>
	options.UseNpgsql(
		builder.Configuration.GetConnectionString("DefaultConnection")
		?? throw new InvalidOperationException("Database connection string is missing.")));

var dataProtection = builder.Services.AddDataProtection()
	.SetApplicationName("AccentSteps")
	.PersistKeysToDbContext<AppDbContext>();

if (builder.Configuration["DataProtection:CertificatePath"] is { Length: > 0 } certificatePath)
{
	var certificate = X509CertificateLoader.LoadPkcs12FromFile(certificatePath,
		builder.Configuration["DataProtection:CertificatePassword"], X509KeyStorageFlags.EphemeralKeySet);
	if (!certificate.HasPrivateKey)
		throw new InvalidOperationException("Data Protection requires the certificate's private key.");
	dataProtection.ProtectKeysWithCertificate(certificate);
}

builder.Services.AddIdentity<IdentityUser, IdentityRole>(options =>
{
	options.User.RequireUniqueEmail = true;
})
.AddEntityFrameworkStores<AppDbContext>()
.AddDefaultTokenProviders();

builder.Services.ConfigureApplicationCookie(options =>
{
	options.Cookie.Name = "AccentSteps.Auth";
	options.Cookie.HttpOnly = true;
	options.Cookie.SameSite = SameSiteMode.Lax;
	options.Cookie.SecurePolicy = cookieSecurePolicy;
	options.ExpireTimeSpan = TimeSpan.FromHours(8);
	options.SlidingExpiration = true;
});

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

if (app.Configuration.GetValue<bool>("RENDER"))
{
	if (app.Configuration.GetValue<bool>("ForwardedHeaders_Enabled"))
		throw new InvalidOperationException(
			"Unset ASPNETCORE_FORWARDEDHEADERS_ENABLED on Render. It bypasses TrustedProxies.");

	var proxies = app.Configuration.GetSection("TrustedProxies").GetChildren().ToArray();
	if (proxies.Length == 0)
		throw new InvalidOperationException(
			"Render requires a trusted proxy. Set TrustedProxies__0 to the verified ingress proxy IP.");

	var options = new ForwardedHeadersOptions
	{
		ForwardedHeaders = ForwardedHeaders.XForwardedProto,
		ForwardLimit = 1
	};

	// Replace the loopback defaults with only the configured immediate peers.
	options.KnownIPNetworks.Clear();
	options.KnownProxies.Clear();
	foreach (var entry in proxies)
	{
		// TryParse also accepts abbreviated IPv4 addresses such as 127.1.
		if (!IPAddress.TryParse(entry.Value, out var proxy) ||
			proxy.Equals(IPAddress.Any) || proxy.Equals(IPAddress.IPv6Any) ||
			(proxy.AddressFamily == AddressFamily.InterNetwork && proxy.ToString() != entry.Value))
			throw new InvalidOperationException(
				$"TrustedProxies__{entry.Key} must be a single IPv4 or IPv6 proxy address.");

		options.KnownProxies.Add(proxy);
	}

	app.UseForwardedHeaders(options);
}
else
{
	app.UseHttpsRedirection();
}

app.UseDefaultFiles();
app.UseStaticFiles();

app.UseAuthentication();
app.UseAuthorization();
app.UseAntiforgery();

app.MapGet("/antiforgery-token", (IAntiforgery antiforgery, HttpContext context) =>
{
	if (cookieSecurePolicy == CookieSecurePolicy.Always && !context.Request.IsHttps)
		return Results.BadRequest("HTTPS is required to issue an antiforgery token.");

	var tokens = antiforgery.GetAndStoreTokens(context);
	return Results.Ok(new { token = tokens.RequestToken });
});

app.MapAuthEndpoints();
app.MapAdminEndpoints();
app.MapRecordingsEndpoints();
app.MapFeedbackEndpoints();

app.MapHealthChecks("/health");

app.Run();

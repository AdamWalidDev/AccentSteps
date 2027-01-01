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
using Microsoft.AspNetCore.RateLimiting;

if (args is ["prepare-admin-recovery"])
{
	AdminRecovery.Prepare();
	return;
}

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
builder.Services.AddScoped<BetaSignupLinks>();
builder.Services.AddScoped<FeedbackLimitService>();
builder.Services.AddScoped<RecordingLimitService>();
builder.Services.AddMemoryCache();
builder.Services.AddScoped<WordAssessmentService>();
builder.Services.AddScoped<RecommendationService>();
builder.Services.AddScoped<RecordingCheckService>();
builder.Services.AddScoped<GuestTrialService>();
builder.Services.AddRateLimiter(options =>
{
	options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
	options.AddFixedWindowLimiter("guest-usage", limiter =>
	{
		limiter.PermitLimit = 120;
		limiter.Window = TimeSpan.FromMinutes(1);
		limiter.QueueLimit = 0;
	});
	// Bound uploads and decoding even when all clients share the Render proxy.
	options.AddFixedWindowLimiter("guest-uploads", limiter =>
	{
		limiter.PermitLimit = 20;
		limiter.Window = TimeSpan.FromMinutes(1);
		limiter.QueueLimit = 0;
	});
});

var initializeBeta = builder.Configuration.GetValue<bool>("Beta:Initialize");
if (initializeBeta && (!builder.Environment.IsProduction() || !builder.Configuration.GetValue<bool>("RENDER")))
	throw new InvalidOperationException("Beta initialization requires the production Render service.");

builder.Services.AddDbContext<AppDbContext>(options =>
	options.UseNpgsql(initializeBeta
		? BetaDeployment.ConnectionString(builder.Configuration)
		: builder.Configuration.GetConnectionString("DefaultConnection")
			?? throw new InvalidOperationException("Database connection string is missing.")));

var dataProtection = builder.Services.AddDataProtection()
	.SetApplicationName("AccentSteps")
	.PersistKeysToDbContext<AppDbContext>();

var certificatePath = builder.Configuration["DataProtection:CertificatePath"];
var encodedCertificate = builder.Configuration["DataProtection:CertificateBase64"];
var certificatePassword = builder.Configuration["DataProtection:CertificatePassword"];
if (!string.IsNullOrEmpty(certificatePath) && !string.IsNullOrEmpty(encodedCertificate))
	throw new InvalidOperationException("Use only one Data Protection certificate source.");

if (!string.IsNullOrEmpty(encodedCertificate) || !string.IsNullOrEmpty(certificatePath))
{
	var certificate = !string.IsNullOrEmpty(encodedCertificate)
		? X509CertificateLoader.LoadPkcs12(Convert.FromBase64String(encodedCertificate),
			certificatePassword, X509KeyStorageFlags.EphemeralKeySet)
		: X509CertificateLoader.LoadPkcs12FromFile(certificatePath!,
			certificatePassword, X509KeyStorageFlags.EphemeralKeySet);
	if (!certificate.HasPrivateKey)
		throw new InvalidOperationException("Data Protection requires the certificate's private key.");
	dataProtection.ProtectKeysWithCertificate(certificate);
}
else if (initializeBeta)
{
	throw new InvalidOperationException("A Data Protection certificate is required for the beta.");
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
	await BetaDeployment.EnsureRolesAsync(scope.ServiceProvider);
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

if (initializeBeta)
	await BetaDeployment.InitializeAsync(app);

app.UseDefaultFiles();
app.UseStaticFiles();

app.UseRateLimiter();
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
app.MapRecommendationEndpoints();
app.MapGuestTrialEndpoints();
app.MapFeedbackEndpoints();
app.MapPracticeActivityEndpoints();

app.MapHealthChecks("/health");

app.Run();

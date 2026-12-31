using System.Security.Cryptography;
using AccentSteps.Api.Data;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Services;

public sealed class GuestTrialService(AppDbContext db, IConfiguration configuration, IDataProtectionProvider protection,
	IWebHostEnvironment environment, IHostApplicationLifetime lifetime, ILogger<GuestTrialService> logger)
{
	private const string Sample = "It was a rainy day. The streets were wet and the sky was gray. People hurried to find shelter from the rain.";
	private const string CookieName = "AccentSteps.Guest";
	private static readonly TimeSpan Lifetime = TimeSpan.FromDays(365);
	private readonly ITimeLimitedDataProtector protector = protection
		.CreateProtector("AccentSteps.GuestTrial.v1").ToTimeLimitedDataProtector();
	private readonly int dailyLimit = Math.Max(0, configuration.GetValue("GuestTrial:DailyLimit", 25));

	public Guid? ReadGuest(HttpContext context)
	{
		if (context.Request.Cookies[CookieName] is not { } value) return null;
		try
		{
			return Guid.TryParseExact(protector.Unprotect(value), "N", out var id) ? id : null;
		}
		catch (CryptographicException)
		{
			return null;
		}
	}

	public Guid GetOrCreateGuest(HttpContext context)
	{
		if (ReadGuest(context) is { } existing) return existing;

		var id = Guid.NewGuid();
		context.Response.Cookies.Append(CookieName, protector.Protect(id.ToString("N"), Lifetime),
			new CookieOptions
			{
				HttpOnly = true, Secure = context.Request.IsHttps || !environment.IsDevelopment(),
				SameSite = SameSiteMode.Strict, MaxAge = Lifetime, Path = "/guest"
			});
		return id;
	}

	public async Task<string> StatusAsync(Guid id, DateTimeOffset now, CancellationToken token)
	{
		if (dailyLimit == 0) return "disabled";
		if (await db.GuestTrials.AnyAsync(row => row.GuestId == id, token)) return "used";
		var today = new DateTimeOffset(now.UtcDateTime.Date);
		if (await db.GuestTrials.CountAsync(row => row.CreatedAt >= today, token) >= dailyLimit) return "daily";
		if (await db.GuestTrials.CountAsync(row => row.CreatedAt > now.AddMinutes(-1), token) >= 3) return "busy";
		return "available";
	}

	private async Task<string> ReserveAsync(Guid id, CancellationToken token)
	{
		await using var transaction = await db.Database.BeginTransactionAsync(token);
		// Serialize only the short reservation, across all processes. Recheck after
		// acquiring the lock, then release it before any Azure work starts.
		await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(847021, 1)", token);
		var now = DateTimeOffset.UtcNow;
		var status = await StatusAsync(id, now, token);
		if (status != "available") return status;

		await db.GuestTrials.Where(row => row.CreatedAt < now - Lifetime).ExecuteDeleteAsync(token);
		db.GuestTrials.Add(new GuestTrial { GuestId = id, CreatedAt = now });
		await db.SaveChangesAsync(token);
		await transaction.CommitAsync(token);
		return status;
	}

	public async Task<IResult> SubmitAsync(Guid id, Func<string, CancellationToken, Task<SpeechAssessment?>> assess,
		CancellationToken token)
	{
		var reservation = await ReserveAsync(id, token);
		if (reservation != "available") return Refuse(reservation);

		// A disconnect, provider failure or silence must never free a slot that Azure may bill.
		SpeechAssessment? assessment;
		try
		{
			assessment = await assess(Sample, lifetime.ApplicationStopping);
		}
		catch (Exception ex) when (!lifetime.ApplicationStopping.IsCancellationRequested)
		{
			logger.LogWarning("Guest assessment failed ({ErrorType}).", ex.GetType().Name);
			return Results.Ok(new { message = "Speech assessment was unavailable. Your free check was used.",
				assessment = (SpeechAssessment?)null });
		}

		if (assessment is not null)
		{
			try
			{
				await db.GuestTrials.Where(row => row.GuestId == id)
					.ExecuteUpdateAsync(update => update.SetProperty(row => row.Completed, true), lifetime.ApplicationStopping);
			}
			catch (Exception ex)
			{
				// Don't throw away a paid result if only analytics failed.
				logger.LogWarning("Guest completion count failed ({ErrorType}).", ex.GetType().Name);
			}
		}
		var message = assessment is null ? "No speech detected. Your free check was used."
			: $"Pronunciation score: {assessment.PronunciationScore:F0}/100.";
		return Results.Ok(new { message, assessment });
	}

	public async Task<IResult> SummaryAsync(CancellationToken token)
	{
		const int windowDays = 30;
		var today = new DateTimeOffset(DateTime.UtcNow.Date);
		var counts = await db.GuestTrials.Where(row => row.CreatedAt >= today.AddDays(1 - windowDays))
			.GroupBy(row => 1)
			.Select(group => new
			{
				Attempts = group.Count(), Completed = group.Count(row => row.Completed),
				Today = group.Count(row => row.CreatedAt >= today)
			}).SingleOrDefaultAsync(token);
		var todayAttempts = counts?.Today ?? 0;
		return Results.Ok(new
		{
			windowDays, attempts = counts?.Attempts ?? 0, completed = counts?.Completed ?? 0,
			todayAttempts, dailyLimit, remaining = Math.Max(0, dailyLimit - todayAttempts)
		});
	}

	internal static IResult Refuse(string status) => Results.Json(new { status }, statusCode: status switch
	{
		"used" => StatusCodes.Status409Conflict,
		"disabled" => StatusCodes.Status503ServiceUnavailable,
		_ => StatusCodes.Status429TooManyRequests
	});
}

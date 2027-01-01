using System.Security.Cryptography;
using System.Text;
using AccentSteps.Api.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Primitives;

namespace AccentSteps.Api.Services;

public sealed class RecordingCheckService(
	AppDbContext db, RecordingLimitService limits, WordAssessmentService words, IMemoryCache cache,
	IHostApplicationLifetime lifetime, ILogger<RecordingCheckService> logger)
{
	private static readonly TimeSpan ResultLifetime = TimeSpan.FromMinutes(15);
	private record Result(string RecordingId, long Bytes, string Message, SpeechAssessment? Assessment, bool CanRetry);

	// Only the process that reserved the check can run it or its one explicit provider retry.
	// Keep fingerprints in memory only. Never cache the upload, passage or an assessment task.
	private sealed record Input(byte[] AudioHash, byte[] PassageHash);
	private sealed class Entry(Input input, DateOnly localDate)
	{
		private readonly Lock gate = new();
		private Result? completed;
		public Input Fingerprint { get; } = input;
		public DateOnly LocalDate { get; } = localDate;

		public bool Matches(Input other) => Fingerprint.AudioHash.AsSpan().SequenceEqual(other.AudioHash)
			&& Fingerprint.PassageHash.AsSpan().SequenceEqual(other.PassageHash);

		public bool TryBeginRetry()
		{
			lock (gate)
			{
				if (completed is not { CanRetry: true }) return false;
				completed = null;
				return true;
			}
		}

		public void Complete(Result result)
		{
			lock (gate) completed = result;
		}

		public IResult Read()
		{
			lock (gate) return completed is null ? Results.Accepted() : Results.Ok(completed);
		}
	}

	public async Task<IResult> RecoverAsync(string userId, Guid takeId, CancellationToken cancellationToken)
	{
		var exists = await db.RecordingChecks.AnyAsync(
			row => row.UserId == userId && row.TakeId == takeId, cancellationToken);
		if (!exists)
			return await db.WordAssessments.AnyAsync(row => row.UserId == userId && row.TakeId == takeId, cancellationToken)
				? Results.StatusCode(StatusCodes.Status410Gone) : Results.NotFound();
		return cache.Get<Entry>((userId, takeId))?.Read() ?? Results.StatusCode(StatusCodes.Status410Gone);
	}

	public async Task<IResult> SubmitAsync(string userId, bool exempt, Guid takeId, bool retry,
		string recordingId, IFormFile audio, string passage, Func<CancellationToken, Task<SpeechAssessment?>> assess,
		CancellationToken cancellationToken, int utcOffsetMinutes = 0)
	{
		byte[] audioHash;
		await using (var stream = audio.OpenReadStream())
			audioHash = await SHA256.HashDataAsync(stream, cancellationToken);
		var input = new Input(audioHash, SHA256.HashData(Encoding.UTF8.GetBytes(passage)));
		Entry entry;

		// A retry can only reuse a reservation. It must never create a new one, even after expiry.
		if (!retry)
		{
			// Keep the original practice day even if a provider retry crosses midnight.
			entry = new Entry(input, DateOnly.FromDateTime(DateTime.UtcNow.AddMinutes(utcOffsetMinutes)));
			var response = await ReserveAsync(userId, takeId, exempt, entry, cancellationToken);
			if (response is not null) return response;
		}
		else
		{
			if (cache.Get<Entry>((userId, takeId)) is not { } existing)
				return Results.StatusCode(StatusCodes.Status410Gone);
			if (!existing.Matches(input)) return Results.Conflict();
			if (!existing.TryBeginRetry()) return existing.Read();
			entry = existing;
		}

		// Once the reservation commits, a lost HTTP connection must not cancel the paid work.
		// The speech service has its own duration-based timeout. The endpoint still awaits cleanup.
		Result result;
		try
		{
			var assessment = await assess(lifetime.ApplicationStopping);
			var message = assessment is not null
				? $"Pronunciation score: {assessment.PronunciationScore:F0}/100."
				: exempt ? "No speech detected. Try recording again."
				: retry ? "No speech detected. No extra check used. Try recording again."
				: "No speech detected. One check used. Try recording again.";
			result = new(recordingId, audio.Length, message, assessment, false);
		}
		catch (Exception ex) when (!lifetime.ApplicationStopping.IsCancellationRequested)
		{
			logger.LogWarning("Assessment failed for recording {RecordingId} ({ErrorType}).",
				recordingId, ex.GetType().Name);
			var message = retry
				? "Speech assessment is still unavailable. No extra check was used."
				: exempt ? "Speech assessment is unavailable. You can retry once."
				: "Speech assessment is unavailable. One check used. You can retry once for free.";
			result = new(recordingId, audio.Length, message, null, !retry);
		}

		if (result.Assessment is { } completed)
		{
			try
			{
				await words.RecordAsync(userId, takeId, entry.LocalDate, passage, completed, lifetime.ApplicationStopping);
			}
			catch (Exception ex) when (!lifetime.ApplicationStopping.IsCancellationRequested)
			{
				// A storage failure must never offer a second paid speech assessment.
				logger.LogWarning("Word progress could not be saved for recording {RecordingId} ({ErrorType}).",
					recordingId, ex.GetType().Name);
			}
		}

		entry.Complete(result);
		return Results.Ok(result);
	}

	private async Task<IResult?> ReserveAsync(string userId, Guid takeId, bool exempt, Entry entry,
		CancellationToken cancellationToken)
	{
		await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
		var now = DateTimeOffset.UtcNow;
		await db.RecordingChecks.Where(row => row.CreatedAt < now.AddDays(-1)).ExecuteDeleteAsync(cancellationToken);
		var inserted = await db.Database.ExecuteSqlAsync($"""
			INSERT INTO "RecordingChecks" ("UserId", "TakeId", "CreatedAt")
			SELECT {userId}, {takeId}, {now}
			WHERE NOT EXISTS (
				SELECT 1 FROM "WordAssessments" WHERE "UserId" = {userId} AND "TakeId" = {takeId}
			)
			ON CONFLICT ("UserId", "TakeId") DO NOTHING
			""", cancellationToken);

		if (inserted == 1)
		{
			if (!exempt && !await limits.TryConsumeAsync(userId, cancellationToken))
				return Results.StatusCode(StatusCodes.Status429TooManyRequests);

			// Publish before commit so another request seeing the receipt can find the pending check.
			cancellationToken.ThrowIfCancellationRequested();
			cache.Set((userId, takeId), entry, ResultExpiration());
			await transaction.CommitAsync(CancellationToken.None);
			return null;
		}
		if (cache.Get<Entry>((userId, takeId)) is not { } existing)
			return Results.StatusCode(StatusCodes.Status410Gone);
		return existing.Matches(entry.Fingerprint) ? existing.Read() : Results.Conflict();
	}

	private static MemoryCacheEntryOptions ResultExpiration()
	{
		// Absolute expiry blocks late reads. The timer also evicts the entry on an idle server.
		var timer = new CancellationTokenSource(ResultLifetime);
		return new MemoryCacheEntryOptions()
			.SetAbsoluteExpiration(ResultLifetime)
			.AddExpirationToken(new CancellationChangeToken(timer.Token))
			.RegisterPostEvictionCallback(static (_, _, _, state) => ((CancellationTokenSource)state!).Dispose(), timer);
	}
}

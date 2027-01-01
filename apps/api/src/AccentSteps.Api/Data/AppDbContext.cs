using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;

namespace AccentSteps.Api.Data
{
	public class AppDbContext(DbContextOptions<AppDbContext> options)
		: IdentityDbContext(options), IDataProtectionKeyContext
	{
		public DbSet<DataProtectionKey> DataProtectionKeys => Set<DataProtectionKey>();

		public DbSet<BetaSignupLink> BetaSignupLinks => Set<BetaSignupLink>();

		public DbSet<DailyPracticeActivity> DailyPracticeActivities =>
			Set<DailyPracticeActivity>();

		public DbSet<WordAssessment> WordAssessments => Set<WordAssessment>();

		public DbSet<WordProgress> WordProgress => Set<WordProgress>();

		public DbSet<SoundAssessment> SoundAssessments => Set<SoundAssessment>();

		public DbSet<SoundProgress> SoundProgress => Set<SoundProgress>();

		public DbSet<RecordingCheck> RecordingChecks => Set<RecordingCheck>();

		public DbSet<GuestTrial> GuestTrials => Set<GuestTrial>();

		public DbSet<DailyRecordingUsage> DailyRecordingUsages =>
			Set<DailyRecordingUsage>();

		public DbSet<DailyFeedbackUsage> DailyFeedbackUsages =>
			Set<DailyFeedbackUsage>();

		protected override void OnModelCreating(ModelBuilder builder)
		{
			base.OnModelCreating(builder);

			builder.Entity<WordAssessment>().HasMany(word => word.Sounds)
				.WithOne(sound => sound.WordAssessment)
				.HasForeignKey(sound => new { sound.UserId, sound.TakeId, sound.WordId })
				.OnDelete(DeleteBehavior.Cascade);

			const string schedule =
				"""("ReviewStage" BETWEEN 0 AND 3 AND "NextReviewDate" IS NOT NULL AND "NextReviewDate" > "LastAssessedOn") """ +
				"""OR ("ReviewStage" = 4 AND "NextReviewDate" IS NULL)""";
			builder.Entity<WordProgress>().ToTable(table =>
				table.HasCheckConstraint("CK_WordProgress_ReviewSchedule", schedule));
			builder.Entity<SoundProgress>().ToTable(table =>
			{
				table.HasCheckConstraint("CK_SoundProgress_ReviewSchedule", schedule);
				table.HasCheckConstraint("CK_SoundProgress_MissedDays",
					"""("MissedDays" > 0 AND "LastMissedOn" <= "LastAssessedOn")""");
			});
		}
	}
}

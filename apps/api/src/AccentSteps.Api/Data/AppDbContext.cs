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

		public DbSet<RecordingCheck> RecordingChecks => Set<RecordingCheck>();

		public DbSet<GuestTrial> GuestTrials => Set<GuestTrial>();

		public DbSet<DailyRecordingUsage> DailyRecordingUsages =>
			Set<DailyRecordingUsage>();

		public DbSet<DailyFeedbackUsage> DailyFeedbackUsages =>
			Set<DailyFeedbackUsage>();
	}
}

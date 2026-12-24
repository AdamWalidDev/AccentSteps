using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;

namespace AccentSteps.Api.Data
{
	public class AppDbContext(DbContextOptions<AppDbContext> options)
		: IdentityDbContext(options)
	{
		public DbSet<DailyRecordingUsage> DailyRecordingUsages =>
			Set<DailyRecordingUsage>();

		public DbSet<DailyFeedbackUsage> DailyFeedbackUsages =>
			Set<DailyFeedbackUsage>();
	}
}

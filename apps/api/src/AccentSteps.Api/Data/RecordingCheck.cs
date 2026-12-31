using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Data;

// A receipt protects the allowance even if the temporary result is lost on restart.
[PrimaryKey(nameof(UserId), nameof(TakeId))]
[Index(nameof(CreatedAt))]
public sealed class RecordingCheck
{
	public required string UserId { get; init; }
	[ForeignKey(nameof(UserId))]
	public IdentityUser User { get; init; } = null!;
	public Guid TakeId { get; init; }
	public DateTimeOffset CreatedAt { get; init; }
}

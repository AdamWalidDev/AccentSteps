using System.ComponentModel.DataAnnotations;
using Microsoft.EntityFrameworkCore;

namespace AccentSteps.Api.Data;

// An anonymous reservation, never linked to an account, IP address or recording.
[Index(nameof(CreatedAt))]
public sealed class GuestTrial
{
	[Key]
	public Guid GuestId { get; init; }
	public DateTimeOffset CreatedAt { get; init; }
	public bool Completed { get; set; }
}

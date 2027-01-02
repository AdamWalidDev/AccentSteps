using System.Security.Claims;
using AccentSteps.Api.Services;

namespace AccentSteps.Api.Endpoints;

public sealed record FeedbackRequest(WordScore FocusWord, string? Language = null);

public static class FeedbackEndpoints
{
	public static void MapFeedbackEndpoints(this WebApplication app)
	{
		app.MapPost("/feedback", async (FeedbackRequest request,
			FeedbackService feedbackService, FeedbackLimitService limitService,
			ClaimsPrincipal user, CancellationToken cancellationToken) =>
		{
			if (request.Language is not (null or "en" or "ar"))
				return Results.BadRequest("Unsupported feedback language.");

			var focusWord = request.FocusWord;
			if (focusWord is null || string.IsNullOrWhiteSpace(focusWord.Word))
			{
				return Results.BadRequest("Please provide a focus word.");
			}

			var phonemes = focusWord.Phonemes ?? [];
			if (focusWord.Accuracy is < 0 or > 100 || phonemes.Any(sound =>
				sound is null || string.IsNullOrWhiteSpace(sound.Phoneme) || sound.Accuracy is < 0 or > 100))
			{
				return Results.BadRequest("Check the phonemes and provide accuracy scores from 0 to 100.");
			}

			var weakestPhoneme = phonemes.MinBy(sound => sound.Accuracy);
			string? feedback = null;
			if (weakestPhoneme is not null)
			{
				if (!user.IsInRole("Admin"))
				{
					var userId = user.FindFirstValue(ClaimTypes.NameIdentifier);
					if (string.IsNullOrEmpty(userId)) return Results.Forbid();

					if (!await limitService.TryConsumeAsync(userId, cancellationToken))
						return Results.StatusCode(StatusCodes.Status429TooManyRequests);
				}

				feedback = await feedbackService.GenerateFeedbackAsync(
					focusWord.Word, weakestPhoneme.Phoneme, arabic: request.Language == "ar");
			}

			return Results.Ok(new { focusWord.Word, focusWord.Accuracy, weakestPhoneme, feedback });
		})
		.RequireAuthorization("BetaAccess")
		.DisableCookieRedirect();
	}
}

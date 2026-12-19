using OpenAI.Responses;

namespace AccentSteps.Api.Services
{
	public sealed class FeedbackService(IConfiguration configuration)
	{
		public async Task<string> GenerateFeedbackAsync(string word, string phoneme)
		{
			var apiKey = configuration["OpenAI:Key"];
			if (string.IsNullOrWhiteSpace(apiKey))
			{
				throw new InvalidOperationException("Set OpenAI:Key before generating feedback.");
			}

#pragma warning disable OPENAI001 // The .NET SDK marks the Responses API as experimental.
			var clientOptions = new ResponsesClientOptions();
			if (configuration["OpenAI:Endpoint"] is { Length: > 0 } endpoint)
			{
				clientOptions.Endpoint = new Uri(endpoint);
			}
			var client = new ResponsesClient(new System.ClientModel.ApiKeyCredential(apiKey), clientOptions);
			var options = new CreateResponseOptions
			{
				Model = "gpt-6-luna",
				Instructions = "Give one short tip for pronouncing the target sound in the word in American English.",
				ReasoningOptions = new() { ReasoningEffortLevel = ResponseReasoningEffortLevel.None },
				MaxOutputTokenCount = 150
			};
			options.InputItems.Add(ResponseItem.CreateUserMessageItem($"Word: '{word}', target sound: /{phoneme}/"));

			ResponseResult response = await client.CreateResponseAsync(options);
			return response.GetOutputText().Trim();
#pragma warning restore OPENAI001
		}
	}
}

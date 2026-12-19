# Recording uploads

The API uses .NET 10 and FFmpeg. From `apps/api/src/AccentSteps.Api`, put
`ffmpeg.exe` (or `ffmpeg`) in `.tools/`, install it on your PATH, or set
`FFmpeg__Path` to the full executable path. The local binary stays out of Git.

For local pronunciation feedback, set `AzureSpeech:Key` and `AzureSpeech:Region`
in the API project's .NET user secrets. Keep the key out of the frontend and
source control. Run `dotnet run --launch-profile http` from the project directory.

## What happens on upload

1. When uploads are enabled, **Stop recording** sends the completed take and
   passage to `POST /recordings`. Discarded takes stay off the server.
2. The API temporarily stores the original audio and a 16 kHz, mono, 16-bit PCM
   WAV in `Recordings/<recordingId>/`. The passage stays in memory.
3. If configured, the API sends the WAV and passage to Azure Speech for
   US English pronunciation assessment. Existing files are never sent automatically.
4. Before returning, the API deletes that upload’s folder, including both audio
   files. Cleanup also runs on conversion or assessment failure, silence and
   cancellation. It leaves earlier recordings and other uploads alone.
5. The response includes `message`, `recordingId`, `bytes` and `assessment`.
   The ID is for correlating logs. Playback uses the browser’s local copy.
   The assessment contains the transcript, pronunciation score and word scores.
   Each word includes `startMs` and `durationMs` for playback in the original take.
   The start time is relative to the beginning of the recording, including pauses.
   Both values are null when the timing cannot be matched to the scored word.
   When pauses split the take, the API weights each segment's score by its word count.
   If there is no speech or Azure is unavailable, `assessment` is null.
   The message explains what happened. Only a service failure sets `canRetry`
   to true so the learner can resend the local take with **Retry assessment**.
   Silence calls for a new recording.

If a file is locked, the API retries deletion twice and logs an error if it
still cannot delete the folder. A process crash can also interrupt cleanup.

## Offline upload test

From the repository root with Node.js 24 and FFmpeg available, run

```sh
dotnet build apps/api/src/AccentSteps.Api -c Release
node --test apps/api/tests/recordings.test.mjs
```

The test uses a generated WebM tone, a temporary folder and disabled speech
credentials. It checks that invalid audio and failed assessments leave no
temporary files and that an existing recording stays intact.

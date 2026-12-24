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

## Daily beta limits

Each tester has separate allowances of 10 recordings and 30 AI feedback requests
per UTC day. Admins are exempt. PostgreSQL reserves one feedback request before
the OpenAI call. A failed provider call still uses that slot. Requests with
invalid scores or no phonemes use none. Once the allowance runs out,
`POST /feedback` returns HTTP 429 before calling OpenAI. Playback and existing
tips remain available.

Apply the `AddDailyFeedbackUsage` EF migration before running this API version.

## Offline upload and feedback tests

Use Node.js 24, FFmpeg and Docker with the `postgres:17-alpine` image installed.
Restore the project’s EF tools, then run these commands from the repository root.

```sh
dotnet build apps/api/src/AccentSteps.Api -c Release
node --test apps/api/tests/recordings.test.mjs
```

The test uses a generated WebM tone, a temporary folder and disabled speech
credentials. It checks that invalid audio and failed assessments leave no
temporary files and that an existing recording stays intact. The feedback test
uses a local OpenAI substitute and disposable PostgreSQL accounts to check
the limit, concurrent requests, independent testers and the Admin exemption.

## Inviting beta testers

Sign in as an Admin, open **Invite beta tester** on the lesson page, enter
the tester’s email and choose **Create link**. Use **Copy link** and send it
privately to the intended tester. Anyone with the link can set the initial
password. AccentSteps sends no email. The link expires after 24 hours and
works once. To replace a lost or expired link, enter the same email again
and choose **Replace link**. This invalidates the first link.

The link uses the website’s current origin. A localhost link works only on
your computer. For remote testers, open the deployed HTTPS website with
`VITE_ENABLE_UPLOAD=true` set at build time. Route `/admin`, `/auth`,
`/antiforgery-token`, `/recordings` and `/feedback` to the same API.
Keep the API’s ASP.NET Core Data Protection keys across restarts.

`POST /admin/beta-testers` creates the invited account. It requires the Admin
role and always assigns BetaTester. The public invitation endpoints check
an Identity token tied to that account before showing the email or setting
its first password. The app removes the invitation from the address bar.
Reopen the original link if you refresh before finishing setup.

### Testing invitations locally

With Docker running, the `postgres:17-alpine` image installed and the
project’s EF tools restored, run these commands from the repository root
in PowerShell. The test creates a temporary PostgreSQL container and stops
it after the check.

```powershell
dotnet build apps/api/src/AccentSteps.Api -c Release
$env:RUN_INVITATION_TESTS = '1'
node --test apps/api/tests/invitations.test.mjs
```

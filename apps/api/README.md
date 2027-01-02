# Recording uploads

The API uses .NET 10 and FFmpeg. From `apps/api/src/AccentSteps.Api`, put
`ffmpeg.exe` (or `ffmpeg`) in `.tools/`, install it on your PATH, or set
`FFmpeg__Path` to the full executable path. The local binary stays out of Git.

For local pronunciation feedback, set `AzureSpeech:Key` and `AzureSpeech:Region`
in the API project's .NET user secrets. Keep the key out of the frontend and
source control. Run `dotnet run --launch-profile http` from the project directory.

## Database and Data Protection

Use the API's existing PostgreSQL connection. From `apps/api/src/AccentSteps.Api`,
verify the target database, then apply the migrations **before starting the API**.

```sh
dotnet tool restore
dotnet ef database update --configuration Release
```

The `AddDataProtectionKeys` migration adds one table. The API reads and writes
the key ring there under the stable application name `AccentSteps`. Use a separate
database for each environment. Keep the table private to the server and include
it in backups. Changing from the old key store can invalidate existing sessions
and pending invitations once. Sign in again and replace any affected invitations.

For production, mount a password-protected PFX with its RSA private key as a
runtime secret. Set `DataProtection__CertificatePath` to the mounted path and
`DataProtection__CertificatePassword` to its password **before the first start**.
Keep both outside the image and database. Retain the certificate for future
restarts. An explicit key store alone does not encrypt key XML. Without a
certificate the keys are stored in plaintext, and adding one later only protects
new keys. Never print the XML or grant browser clients access to this table.

## Docker

From the repository root, run `docker build -t accentsteps:beta .`. The image
builds the web client with uploads enabled and serves it from ASP.NET Core
on the same origin. It contains FFmpeg and the Linux Azure Speech dependencies.
The non-root process listens on `PORT` (default 10000). Use `/health` for liveness.

Supply `ConnectionStrings__DefaultConnection`, `AzureSpeech__Key`,
`AzureSpeech__Region` and `OpenAI__Key` at runtime. Use the certificate settings
above and the verified ingress addresses below. Migrations and account setup
are separate from starting the container. A separate Vercel deployment needs
its own build flag and same-origin API routing.

## Two-person beta on Render

The root `render.yaml` provisions one free Frankfurt web service and a private
PostgreSQL 18 database. Use the same branch for the Blueprint and the web
service. Deploy manually. Keep the branch available until both have moved
to the branch that will replace it. The free database expires after 30 days.

- The Blueprint binds the five PG settings to the internal database. With
  `Beta__Initialize=true`, the single instance runs migrations and ensures
  both roles exist before serving traffic. Use a separate migration job
  before scaling beyond one instance.
- Supply the three provider settings and the Base64-encoded password-protected
  RSA PFX and its password in Render. Retain the same certificate across deploys.
  Use only one certificate source. Never expose these settings to Vite.
- For the first start, supply the owner's email and a fresh ASP.NET Identity
  password hash as `Beta__AdminEmail` and `Beta__AdminPasswordHash`. Clear
  both settings after verifying sign-in. Initialization skips an existing admin
  and never promotes another account. No public registration is enabled.
- The beta command starts HAProxy on `PORT` and binds Kestrel only to
  `127.0.0.1:8081`. Only the local proxy is trusted. It checks the Render
  hostname (except for health probes) and replaces forwarded headers. This
  assumes [Render's HTTPS edge](https://render.com/docs/web-services#connecting-from-the-public-internet)
  and [no inbound private connections on Free](https://render.com/docs/free).
  Revisit this boundary before changing plan, network exposure or hostname.
- Verify `/health`, the home page and secure cookies at `/antiforgery-token`,
  then verify admin sign-in and sign-out. No invitations are sent at startup.

## HTTPS behind Render without the beta proxy

Render sets `RENDER=true` and terminates public HTTPS before forwarding the
request to the API. Before deployment, configure **Environment** on the API
web service with the IP addresses of the proxies that connect directly to it.

1. Confirm the full set of ingress peer addresses for this service with Render.
   The relevant address is the immediate TCP peer (`RemoteIpAddress`), not
   the public hostname, client IP or Render outbound IP list. If the peers
   change, update the list before routing traffic through the new addresses.
2. Set `TrustedProxies__0` to the first verified IP. Add `TrustedProxies__1`,
   `TrustedProxies__2`, etc. for additional peers. Each value is one IPv4 or
   IPv6 address, without a port, CIDR suffix or comma-separated list.
   Leave `ASPNETCORE_FORWARDEDHEADERS_ENABLED` unset.
3. Deploy and request `/antiforgery-token` through the public HTTPS URL.
   Check for HTTP 200, a nonempty token and a Secure cookie. A 400 means the
   API did not see HTTPS. Check the peer list and the last `X-Forwarded-Proto`
   value. A successful `/health` check alone does not verify HTTPS forwarding.

The API trusts one forwarded scheme from a listed peer. Startup fails on
Render if the list is missing or invalid. Local development needs no proxy
settings. Never populate the list with guessed addresses or trust all peers.

To run the production proxy checks locally after a Release build, use
`node --test apps/api/tests/proxies.test.mjs` from the repository root.
The successful token check uses a disposable PostgreSQL container. See the
offline test prerequisites below.

## Public sample and Azure budget

Share `/?try=1` on the web origin after deploying the API and applying
`AddGuestTrials`. Render beta initialization applies the migration on startup.
The sample opens immediately on a static frontend. See the
[Vercel setup](../../docs/vercel-deployment.md) for API routing.

- **Check pronunciation** sends audio to `POST /guest/check` with an antiforgery
  token. The server supplies the fixed “A rainy day” passage. It accepts up to
  2 MiB and 20 seconds of decoded audio. Conversion failures and overlong takes
  consume no checks. Recording, playback and word comparisons run locally.
  Guests never use the OpenAI coaching endpoint.
- **GuestTrial__DailyLimit** defaults to **25** reservations per UTC day. Set
  it to **0** and restart to pause guest checks. Keep it identical across
  instances. At the default this limits guest submissions to 500 seconds of
  audio per UTC day. It does not cap the Azure invoice, beta or admin usage.
- PostgreSQL serializes reservations and limits all guests together to three
  in any rolling minute. The API also limits each instance to 20 guest uploads
  and 120 availability requests per minute, with three simultaneous processing
  slots. The limits do not depend on forwarded client addresses.
- `GET /guest/usage` issues a protected, HTTP-only, one-year browser cookie.
  One reservation per cookie is committed before Azure, even if a response
  is lost, speech is absent or the provider fails. There is no guest retry.
  Clearing cookies, using a different browser or switching domains can
  create a new identity. The shared budget still applies.
- The guest table stores a random ID, UTC reservation time and a completion
  flag. Reservations older than 365 days are pruned on the next reservation.
  Temporary files use the same cleanup as account uploads. No guest results
  are stored for later recovery.
- Open **Practice analytics → Guest trials** as an admin. The separate
  `GET /admin/guest-trials` reports accepted checks and assessments with
  feedback over the last 30 UTC dates, plus today's allowance. Feedback
  counts indicate a nonempty result on the server. They cannot establish
  that the browser received it. Local-only visitors are excluded.

## Account recording limits and privacy

Recording stops at 60 seconds. A timeout keeps the take in the browser for
playback. **Stop** also keeps audio local. **Check pronunciation** submits
an eligible take. Only an explicit **Retry check** after a provider failure
resends the take for assessment. **Get result** sends no audio. Audio
over 5 MiB stays local. The server independently checks the file size (413),
limits the entire request to 5 MiB plus 64 KiB for the form, and checks decoded
PCM duration (422). Failed limit checks use no daily slot and make no provider
calls. FFmpeg stops decoding after one sample past the limit.

The recording notice explains local playback, submission on **Check pronunciation**,
temporary server files, Azure Speech assessment and the word and target sound
sent to OpenAI. Testers can record, replay, record again or move on without
using a check. Direct privacy questions and deletion requests to the sender
of the invitation.

## What happens on upload

1. When uploads are enabled, **Check pronunciation** sends the completed take,
   passage, browser-generated `takeId` and local UTC offset in minutes
   to `POST /recordings`. Discarded takes stay off the server.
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
   Silence uses one check and calls for a new recording. Only the first
   service failure sets `canRetry` to true.

If a file is locked, the API retries deletion twice and logs an error if it
still cannot delete the folder. A process crash can also interrupt cleanup.

## Recovering a pronunciation check

Deploy the API with the `AddRecordingChecks` migration before the new client.
The client creates a random UUID per take and keeps it with the local audio
until the take is replaced or practice is closed. Cancelling a retake restores
the previous ID. Older clients that omit the ID still submit independent
checks and cannot recover them.

After audio validation, PostgreSQL records the account, take ID and timestamp
in the same transaction that reserves the daily check. A rejected request
leaves no reservation. Only the first submission starts assessment. Once
reserved, assessment runs to completion or its normal timeout even if the
browser disconnects. Upload cleanup still runs. Deleting an account cascades
to its receipts. Each new reservation clears receipts older than 24 hours.

The single beta API instance keeps the result, including transcript, scores,
word timings and fingerprints of the audio and passage, in memory for up to
15 minutes from reservation. It stores no audio in the cache or database.
A restart or cache eviction can lose a result. The receipt still prevents
a second charge during the 24-hour window. Revisit result sharing before
scaling to multiple API instances.

**Get result** makes an authenticated, read-only `GET /recordings/{takeId}`
for the signed-in account. It works at zero remaining checks, never calls
Azure and never uploads audio. Responses are marked private and no-store.

| Status | Behaviour |
| --- | --- |
| 200 | Show the completed result, including any no-speech or provider failure message. |
| 202 | Still processing. The learner can check the result again. |
| 404 | No receipt or word history for this account and take. The learner can submit the same ID explicitly. |
| 410 | The result is no longer available. Keep local playback and retakes available. |

A duplicate POST with the same ID returns the pending or completed result.
Changed audio or passage conflicts with a cached check (409). On a provider
failure, **Retry check** explicitly resends the same take, passage and ID with
`retry=true`. This can make one more speech request without using a second
daily check. It cannot reserve a new check, even after expiry. Simultaneous
retries share that single attempt.

## Coaching language

`POST /feedback` accepts an optional `language` alongside `focusWord`.
Omit it or use `"en"` for English. Use `"ar"` for a short tip in Modern
Standard Arabic. Other language codes return HTTP 400 before quota is reserved.
The target word and sound remain in American English. The language setting
only changes the instructions for the tip. It has no effect on speech scoring.

## Daily beta limits

Authenticated `GET /recordings/usage` returns the current account’s remaining
checks for the UTC day (`remaining` is null for admins). This read never reserves
a check. The client refreshes on focus, after submission and at midnight UTC.
If the count is unavailable, the server still enforces the limit. A 429 leaves
the take playable and allows unlimited local retakes.

Each tester has separate allowances of 10 pronunciation checks and 30 AI feedback requests
per UTC day. Admins are exempt. PostgreSQL reserves one feedback request before
the OpenAI call. A failed provider call still uses that slot. Requests with
invalid scores or no phonemes use none. Once the allowance runs out,
`POST /feedback` returns HTTP 429 before calling OpenAI. Playback and existing
tips remain available.

## Beta practice analytics

Open **Practice analytics** on the lesson page as an admin. The summary shows
totals and distinct testers for today and the previous 29 UTC days. Only
signed-in beta testers with uploads enabled contribute. Admin and guest
practice, page views, sign-ins and reloading lessons contribute nothing.

- Recording starts include takes later cancelled or timed out. **Record again**
  also counts as a retake start once the microphone starts.
- A completed recording requires a manual **Stop** and nonempty audio.
  A completed retake is local if it replaces an unchecked take and guided if
  the learner had a focus word. It can count toward both rows. A single
  action increments the applicable counters together.
- A pronunciation check counts once per take when the app first confirms
  acceptance, including through result recovery. No speech or no score still
  counts. Replays, retries, rejections and unconfirmed requests add nothing.
- A comparison becomes available once per assessed take, the first time
  **Play both** is enabled. Switching words or cancelling a retake does
  not add another. Each **Play both** playback counts when it starts.
  The highlighted number counts distinct testers with both activities
  in this window. They may have happened on different days or takes.
- Examples include passage, word and phrase playback. Resuming a paused
  passage continues the same play.
- Each active UTC day per account is one session. Every active day after
  that tester's first day in this window counts as a return session.

`POST /practice-activity` accepts a single action name in a JSON object,
such as `{"action":"comparison"}`, with the existing antiforgery header.
Requests are best effort. A failure can cause an undercount and never
consumes an assessment or coaching allowance.

The `AddDailyPracticeActivity` migration creates a separate table with the
account ID, UTC date and four counters. `ExtendPracticeCounters` adds five
columns that default to zero. Existing counts are preserved. The new
metrics have no historical backfill. Deploy the API with the migration
before releasing the updated web app.

The analytics path receives no recordings, words, passage text, scores or
clip timings. There is no event log or browser identifier. A successful
write removes rows older than the window, and deleting an account removes
its counters. `GET /admin/practice-activity` returns only group totals,
even if expired rows still await cleanup.

## Word and sound review schedules

Apply `AddWordProgress`, `AddWordAssessments`, `AddSoundProgress` and
`AddDailyRecommendations` in order before starting the updated API.
A completed signed-in pronunciation check
writes one pass or miss per eligible catalog word and take. Local practice,
guest checks, coaching requests and result recovery do not write history.
Existing word history stays intact. Only new checks with phoneme scores
can add sound history.

Use the speech recognizer’s target locale (currently `en-US`) and the learner’s
local day at submission. The browser sends `utcOffsetMinutes` east of UTC
(−720 to +840). Older clients default to UTC. A provider retry keeps the
original day. Usage limits still follow UTC.

Match timed, scored words to both the submitted passage and the catalog
in `PracticeCatalog`. Keep this vocabulary in sync with `passage.ts`.
As in the practice screen, 80 or above passes. Skip invalid scores, missing
timings, insertions, omissions and conflicting results for a repeated word.
Word history stores the account, take ID, locale, catalog word ID, local
date and outcome. It contains no numeric scores, audio or transcript.
Deleting an account removes its history and schedules.

The first miss starts a schedule for tomorrow. A successful due review
advances to 3, 7 and 14 days, then retires the word. A later miss brings
it back tomorrow. Early retries cannot advance the schedule. A first pass
goes into history without starting a schedule.

History and schedules commit together. Once history exists for a take, its
ID cannot spend another check even after the 24-hour receipt expires.
If saving fails, the API logs a warning and returns the completed speech
result without offering another paid attempt.

### How sound evidence affects practice

Each `SoundAssessment` belongs to a `WordAssessment` and records a target
IPA sound and a pass or miss. The sound score must reach 80 to pass,
independently of the word score. A low score cannot tell us which other
sound the learner produced. Missing, invalid or unsupported phonemes leave
the word result usable. Keep `PracticeSounds` aligned with the American
English sounds in `coachingSound.ts`.

For each word, keep one result per sound. Skip the sound if repetitions
disagree. If different words in the same take disagree about a sound,
keep their individual results and leave its schedule unchanged.

`SoundProgress` follows the word review intervals independently for each
account, target locale and sound. Two misses on /θ/ in **three** and
**thirty** in one take keep both word examples and schedule one review.
`MissedDays` counts distinct local days with a miss in the current review
cycle. Only treat a difficulty as recurring after at least two such days.
After retirement, the next miss starts a new cycle at one.

### Daily recommendations

For a signed-in learner, request
`GET /recommendations/daily?utcOffsetMinutes=60&difficulty=Intermediate`.
Use the same offset as recording checks. The offset defaults to zero.
The optional difficulty is `Beginner`, `Intermediate` or `Advanced`.
Omit it to consider every lesson. The server chooses the account and
target accent. The first request saves one set per account, accent and
local day. Refreshing or changing filters keeps that set until tomorrow.

The response contains the local `practiceDate`, `targetLocale`, optional
`phoneme`, an `explanation`, `words` and the recommended `passage`.
Each word has a stable `wordId`, display text in `word`, a `kind` of
`review` or `new`, and a `completed` flag. For playback, look up its own
`passageId` and zero-based `exampleWordIndex` in `passage.ts`. The best
example for one word can be in a different lesson from the suggested
passage. No recommendation or completion request calls a speech,
coaching or synthesis provider.

- Rank due words and sounds by repeated misses on distinct local days
  in the last 30 days, then earliest due date and stable ID. A single
  miss can trigger review without establishing a pattern.
- Choose up to two due words for the same assessed sound. A missed
  sound in a passing word can supply an example if the word has no
  schedule. Keep the highest ranked due word unless an unrelated
  sound has stronger recurring evidence.
- Add at most one unfamiliar example from the American English sound
  index. Previously assessed and scheduled words and locally completed
  new words are ineligible. With only word evidence, return due words
  without assigning a sound. With nothing due, offer a starter passage.
- Choose the eligible lesson covering the most distinct target words,
  breaking ties by the number of matching sound examples and lesson ID.

A completed pronunciation check marks its matching words practised on
the existing set, regardless of pass or miss. To mark a local exercise,
send `POST /recommendations/daily/complete` with the antiforgery header
and a JSON body using the date and ID from the set.

```json
{"practiceDate":"2027-01-02","wordId":"three","utcOffsetMinutes":60}
```

Repeated completions return 204. A stale date returns 409 and a word
outside the learner’s set returns 404. Local completion never changes
assessment history, mastery or allowances. Account deletion removes
saved sets.

### Checking the schedules

Run the schedule and database checks with the same prerequisites and
Release build as the tests below.

```sh
node --test apps/api/tests/wordProgress.test.mjs apps/api/tests/recommendations.test.mjs
```

## Offline upload, feedback and analytics tests

Use Node.js 24, FFmpeg and Docker with the `postgres:17-alpine` image installed.
Restore the project’s EF tools, then run these commands from the repository root.

```sh
dotnet build apps/api/src/AccentSteps.Api -c Release
node --test apps/api/tests/recordings.test.mjs apps/api/tests/guestTrials.test.mjs apps/api/tests/proxies.test.mjs apps/api/tests/practiceActivity.test.mjs
```

The test uses a generated WebM tone, a temporary folder and disabled speech
credentials. It checks that invalid audio and failed assessments leave no
temporary files and that an existing recording stays intact. The recording
tests cover concurrent duplicates, account isolation, restarts and recovery
at zero checks. A .NET 10 file-based test uses a simulated speech provider
to verify a disconnect still produces one scored result and one provider call.
The feedback test uses a local OpenAI substitute and disposable PostgreSQL accounts to check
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
`/antiforgery-token`, `/recordings`, `/recordings/*`, `/guest/*`, `/feedback` and `/practice-activity` to the same API.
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

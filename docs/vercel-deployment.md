# Frontend demo on Vercel

Import the existing `AdamWalidDev/AccentSteps` GitHub repository into Vercel.

- Production branch: `main`
- Root directory: `apps/web`
- Framework preset: Vite
- Install command: `npm ci`
- Build command: `npm run build`
- Output directory: `dist`
- Node.js version: 24.x

No environment variables or API credentials are required for the frontend demo.
The production demo keeps recording, playback and waveforms in the browser by
default. In local development the existing Vite proxy supports assessment
when a signed-in tester selects **Check pronunciation** or **Retry check**. Stop, playback and
retakes keep audio in memory.

Before enabling production uploads, host the ASP.NET Core API and route
`/auth/*`, `/admin/*`, `/antiforgery-token`, `/recordings`, `/recordings/*`,
`/practice-activity` and `/feedback` to it.
See the [API setup](../apps/api/README.md) for migrations and runtime secrets.
Configure `OpenAI:Key`
only on the API server. Verify antiforgery cookies, uploads and coaching tips
on the deployed site. Then set `VITE_ENABLE_UPLOAD=true` in Vercel and
redeploy. This enables assessment on **Check pronunciation**.
The Vite `server.proxy` setting only applies to local development.

After deploying, check passage navigation, microphone permission handling,
recording, playback and the mobile layout at the public HTTPS address.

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
default. Local development automatically sends a completed take for assessment
when the learner selects **Stop recording**, using the existing Vite proxy.

Before enabling production uploads, host the ASP.NET Core API and route
`/auth/*`, `/admin/*`, `/antiforgery-token`, `/recordings` and `/feedback` to it.
See the [API setup](../apps/api/README.md) for migrations and runtime secrets.
Configure `OpenAI:Key`
only on the API server. Verify antiforgery cookies, uploads and coaching tips
on the deployed site. Then set `VITE_ENABLE_UPLOAD=true` in Vercel and
redeploy. This enables automatic assessment on **Stop recording**.
The Vite `server.proxy` setting only applies to local development.

After deploying, check passage navigation, microphone permission handling,
recording, playback and the mobile layout at the public HTTPS address.

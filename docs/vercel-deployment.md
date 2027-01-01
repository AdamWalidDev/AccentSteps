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

## Enable the public trial

1. Deploy the API with the [guest trial migration and limits](../apps/api/README.md#public-sample-and-azure-budget).
2. In Vercel production settings, set `RENDER_API_ORIGIN` to the Render service's
   HTTPS origin, such as `https://your-service.onrender.com`. Use the hostname
   accepted by the beta proxy. Set `VITE_ENABLE_UPLOAD=true` and redeploy.
   Keep Azure, OpenAI and database secrets on the API only.
3. `apps/web/vercel.mjs` rewrites only the API paths to that origin. Leave the
   origin unset for a local-only demo. Use a separate test backend for previews.
   The Vite proxy applies only to local development.
4. Open `/try` on the Vercel domain in a fresh browser. Vercel serves
   `/index.html` at that path. Existing `/?try=1` links still work. The sample and mic
   should render while the background availability and session requests
   wake Render. Verify a secure guest cookie, an antiforgery token and the
   local preview. Only **Check pronunciation** spends a guest slot. Confirm
   the guest totals in **Practice analytics** and verify beta sign-in.

Use one public hostname for sharing. A browser cookie is scoped to its host.
Serving the app directly from a sleeping Render service can still delay the
initial page load.

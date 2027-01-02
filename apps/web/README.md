# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```

You can also install [eslint-plugin-react-x](https://npmx.dev/package/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://npmx.dev/package/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])

```

## Arabic and English practice

Open `/try?lang=ar` to share the free sample with Arabic-speaking testers.
For invitations, put `?lang=ar` before the existing `#` fragment. The language
picker is also available on sign-in, in lesson headers and in the mobile menu.
English is the default. The browser remembers the last choice when local
storage is available. Use `?lang=en` to open a link in English.

The Arabic interface reads right to left. Passages, example clips and
American English scoring stay the same. Switching languages keeps the current
take and its score. Local cues cover guests and language changes without a
second audio upload or an additional AI request.

## Daily practice with Pip

Signed-in testers and admins get a daily plan on the Lessons page. The API
uses the browser’s local UTC offset to pick the practice date. Apply the
`AddDailyRecommendations` migration before enabling the API-backed homepage.
When there are no due words, Pip offers the recommended passage. If the
service is unavailable, lessons still work and the page offers a retry.

A finished word recording saves the word ID and practice date. Only
**Check pronunciation** submits audio. Skipping and local retries do not
advance the review schedule. The examples use the existing timed lesson MP3s.

Run `npm run test:browser -- tests/browser/pip.spec.mjs` for the daily flow.
Setting `PIP_PREVIEW` to a directory saves mobile and desktop screenshots
with sample data during this run.

## Pocket Coach browser regression tests

From `apps/web`:

```sh
npm ci
npx playwright install chromium
npm run test:browser
```

The tests launch a local Vite server and mock all authentication and paid API
routes. They exercise keyboard navigation, the 320px, 390px and desktop layouts,
password concealment, pending/error/success states, reduced motion, admin access,
invitation setup and guest recording/playback with a simulated microphone.
No live beta credentials, Azure, OpenAI or backend services are required.
Set `CHROMIUM_PATH` to an installed Chromium executable if needed.

Pocket Coach is the entry screen for signed-out visitors when authentication
is configured (development or `VITE_ENABLE_UPLOAD=true`). Local-only builds
continue directly to the lessons. **Browse lessons** starts local practice,
even if account restoration finishes later. **Try a free pronunciation check**
or `/try` opens the sample without waiting for session restoration. Existing
`/?try=1` links still work. Only
the sample allows a guest upload. See [guest limits](../api/README.md#public-sample-and-azure-budget).

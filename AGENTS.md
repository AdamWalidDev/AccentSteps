# AccentSteps

## MVP scope

- Offer passage practice only, with no format switcher.
- Let learners choose a passage, listen to the example, record themselves,
  play back their take, review pronunciation feedback, and try again.
- Follow the [design guide](docs/design/README.md) for recording states
  and lesson selection.

## Personalized recommendations (post-MVP)

Keep the MVP passage-only. When adding daily practice, use these mobile
references for the AccentSteps layout, branding and interactions.

| Recommended for you | Daily practice |
| --- | --- |
| [<img src="docs/design/accentsteps-recommended-for-you.png" width="270" alt="AccentSteps recommends two review words, a new word and a related story">](docs/design/accentsteps-recommended-for-you.png) | [<img src="docs/design/accentsteps-daily-practice.png" width="270" alt="AccentSteps daily practice with word playback, a highlighted sound, a coaching tip and a retry button">](docs/design/accentsteps-daily-practice.png) |

### Build the daily set

1. Reuse completed assessments. Track word and sound outcomes separately
   by learner, language and target accent. Store the assessment ID, date,
   target, reliable outcome and next review date. Count each assessment
   once. Ignore noisy or inconclusive results. Never infer a specific
   sound substitution from a word score alone.
2. Prioritize recurring difficulties across distinct sessions. Rank due
   items by repeated recent misses, then time overdue, with a stable word
   ID as a tie-breaker. Use a single miss for review without labeling it
   a pattern. With no history, offer a starter passage.
3. Aim for two due review words and one unfamiliar word sharing the
   target sound. Match by pronunciation in the selected accent, not
   spelling. Fill gaps with suitable examples from the existing catalog
   or offer a shorter set. If only word results exist, review those words
   without guessing the sound.
4. Save the set for the learner’s local day. Keep it stable on refresh,
   mark progress and suggest an existing level-appropriate passage with
   the most distinct target words or matching sounds. Explain the choice
   briefly using prior evidence. For example, after repeated difficulty
   with /θ/ in **think** and **three**, add **through** and suggest a
   story containing all three.
5. Start with review intervals of 1, 3, 7 and 14 days. Advance one step
   per successful assessed review day. After the last success, retire
   the word from routine review. A confirmed miss brings it back tomorrow.
   Treat these intervals as tunable defaults. Skips and unscored practice
   leave mastery unchanged.

### Coaching and cost controls

- Build and display recommendations from stored results and catalog data.
  Login, refresh and opening a card must make **zero** Azure, LLM or
  text-to-speech requests. Pre-index passages and reuse approved example
  audio and reviewed tips keyed by locale, target sound and error type.
- Highlight the sound, offer normal and slow playback, give one concrete
  articulation cue and allow unlimited local recording, replay and retry.
  Show “I heard…” only for a supported observation about that take.
  Otherwise use a general cue or clearly label feedback from a past take.
- Separate **Try again** from an explicit **Check pronunciation** action.
  Only the latter submits a daily recording for paid assessment. Enforce
  server-side usage limits, deduplicate submissions by take ID, reuse
  completed results and track assessed audio duration. Keep local practice
  available when the budget is exhausted. No per-attempt LLM is required.
- Before release, test cold starts, missing sound data, repeat submissions,
  review scheduling and isolation between learners and accents. Verify with
  provider spies that browsing and local retries issue no paid calls.

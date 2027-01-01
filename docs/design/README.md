# AccentSteps design references

## Before and after recording

The two phones show the same AccentSteps lesson before and after recording. Keep the
banner and passage in place so the learner can find the word they just read.

[![AccentSteps on mobile before and after recording The coastal drive, with playback and feedback on “three”](accentsteps-coastal-drive-before-after.png)](accentsteps-coastal-drive-before-after.png)

- **Before recording**, keep **Start recording** available beneath CoachFox
  and the listening controls. Keep **Next passage** and the upload notice
  below the orange pill.
- **Start recording** shows a static waveform and **Starting…** immediately.
  Wait for microphone access and capture before starting the timer and live meter.
- **While recording**, show elapsed time above the same button. A white
  microphone waveform and **■ Stop** share the pill. Tapping anywhere on it
  stops the take. Holding **Cancel take** freezes the waveform while recording
  continues. An interrupted tap resumes the waveform. A completed tap releases
  the microphone without submitting audio and restores any previous review.
- **Stop** switches to the player immediately. Keep playback, seeking and
  actions disabled until the browser delivers the final audio. Never preview
  the previous take while waiting. Release the microphone and keep the take in browser memory.
  For an eligible take, show the waveform inside the coach bubble for playback
  and seeking. On touchscreens, narrow layouts and with reduced motion, place
  it there immediately so it never covers the button. On other desktops it
  lifts from the pill. Change the pill to **Check pronunciation** in place.
  Show the cost and remaining daily checks below it. **Record again** and
  **Next passage** use no checks and require no confirmation.
- **Check pronunciation** submits the take. Keep the passage and button centre
  fixed. Fade the label as the pill narrows to a circle over 300 ms and draws
  the white spinner. Keep the caption and navigation space reserved.
  For reduced motion, show each state immediately with a static meter and ring.
- If the connection drops, keep the same take, playback and orange pill.
  **Get result** checks for the original assessment without another upload.
  If the speech service failed, **Retry check** resends the same take once.
  Both actions use the existing spinner, cost no extra check and remain
  available at zero checks. Keep **Record again** and **Next passage** available.
- **During review**, show **Your recording** below the passage with a play
  button, waveform, elapsed time and total duration. Tap the waveform or use
  the arrow keys to seek. Guests, timed-out or oversized takes and
  learners making a new take with no checks left go directly to local review.
- **Record again** and **Cancel take** respond visually on contact. Activate
  them on release so a cancelled touch leaves the current take alone.
  Keep the review visible until the microphone is ready.
- **After a mobile assessment**, keep the passage, coaching card and bottom bar
  in place. Swap playback for a live meter and timer. **Record again** becomes
  **Stop** and **Next passage** becomes **Cancel take** in the same two slots.
  Reveal the passage only if it has scrolled out of view. Pause playback and
  disable the comparison audio during capture. Cancel restores the review.
  Stop shows the new local recording and keeps the previous feedback labelled
  with its source. If another check is available, show its cost and a separate
  **Check pronunciation** button above the two actions.
- For other retakes, switch directly to the live waveform on touchscreens,
  narrow layouts and with reduced motion. On other desktops, expand the
  button into the waveform and bring the passage into view over 300 ms.
- **Guided retakes** underline the selected word in teal once the microphone
  starts. Use the same passage occurrence and coaching sound as the last
  assessment. The fox says “Focus on the ‘th’ in ‘through’” above the timer.
  With no reliable sound, name just the word. With no unambiguous match,
  keep “I’m listening” and leave the passage unmarked.
  Keep the underline during local playback, further retakes and checking.
  Show scores only on assessed takes. Cancel restores the prior view and
  changing passages clears the reminder.
- **When feedback arrives**, highlight the relevant word in the passage and
  show **Worth another try** above the word and keep the numerical score secondary.
  For “three”, show a tip about the
  “th” sound. Let learners compare their pronunciation of that word (**You**)
  with the model pronunciation (**Example**). The **0.75×** toggle slows both the
  passage and word examples, keeping the learner’s own audio at normal speed.

## Tap to Listen

Before the first take, leave an ordinary lesson unmarked. Show **Tap any word
to hear it** below the passage. Tapping or activating a word on the keyboard
plays that exact occurrence and opens the listening card. A suggested word
from the session recap opens the same card silently.

Keep the passage visible. Place the card above **Start recording**, below the
text on mobile and on the right on desktop. CoachFox gives a listening cue.
**Hear word** replays the word. **Hear phrase** plays the short phrase shown
on the card. Follow the spoken words in the passage and use the same **0.75×**
setting for clips and the full example. Closing the card returns focus to the
word. Starting the microphone stops playback, including pending clips.
Cancelling restores the selection without replaying it. After a take, keep
the normal review, feedback and comparison controls.

Use the existing example MP3 and word timings. Group each transcript into
natural phrases in `passage.ts`. Preserve its text and punctuation when joined
with spaces. Offer only the word when a phrase lacks reliable timings.
Listening uses no microphone, pronunciation checks or coaching requests.

## Comparing retakes

- Keep the first matched, assessed recording and the latest one in memory for
  the current passage. Cancel restores the review. Moving to a different
  passage or leaving practice clears the comparison. Unchecked takes never
  replace the first assessed recording or its target. Guest audio stays local.
- Keep the practised word selected when the same occurrence can be matched.
  Compare up to four contiguous words in the first take, latest take and
  example. Shorten the phrase at punctuation, gaps and uncertain matches.
  If only the word matches, play the word alone. Skip pairing when the
  target is missing, ambiguous or untimed.
- Keep the original coaching sound and tip for that occurrence until the learner
  leaves the passage. Use familiar sound names. If sound scores are missing,
  suggest copying the example. If another sound scores lower on a retake,
  keep the comparison focused on the sound the learner practised.
- Give one listening cue and highlight the target in the phrase. **Play both**
  plays the first and latest clips with 400 ms of silence between them.
  Example speed affects only the model voice. Starting another player or a
  recording interrupts playback, including during the pause.
- Mark a word in green when its score rises by at least 10 points from below
  80 on the first take to 80 or above. The fox celebrates a retake only when
  the selected word also crosses 80 with at least a 10-point gain over the
  preceding assessment. These are adjustable feedback rules. Describe score
  changes without claiming the learner is easier to understand.
- On a qualifying retake, animate the fox and sweep mint across the selected
  word once. Revisiting the word or cancelling another take keeps the green
  highlight without replaying the celebration. With reduced motion, show the
  smiling fox and green highlight immediately.
- After a qualifying gain, show **Your score improved** and offer one other
  matched, timed word below 80 if available. Wait for the learner to choose
  it before loading a tip.

## Mobile and desktop after recording

On mobile, place **Record again** and **Next passage** together in the bottom
bar. On desktop, keep them at the bottom of the reading card, beside the
feedback panel. Select a screenshot to see it at full size.

| Mobile | Desktop |
| --- | --- |
| [<img src="accentsteps-coastal-drive-mobile.png" width="240" alt="AccentSteps on mobile with feedback below the recording and both actions in the bottom bar">](accentsteps-coastal-drive-mobile.png) | [<img src="accentsteps-coastal-drive-desktop.png" width="720" alt="AccentSteps on desktop with the passage and recording on the left and feedback on “three” on the right">](accentsteps-coastal-drive-desktop.png) |

## Lesson selection

Show a single list of passages. Keep the cream background, navy text and
orange accents across these screens.

Place the difficulty filters below **Choose your lesson**. Feature the first
matching passage on a peach card with an illustration, difficulty level, word
count, short preview and an orange **Practise passage** button.

On mobile, use the same illustrated card on the first visit and after
practice. Fade the image into peach behind the title and serif excerpt,
keeping the focal point on the right. Keep **Practise passage** inside the
card and stack the compact **More lessons** list below it. Place account
details after the list so the lesson stays in view on small screens.

From 800px wide, show three illustrated cards per row with navigation across
the top. Keep the practice buttons aligned and the grid centred up to 1440px.
For a single difficulty, center the two matching cards. When only one
passage matches, show its illustration beside the full text.

**Next passage** cycles through the selected level, or the whole catalog
under **All levels**. The mobile menu lists all six lessons. Jumping to a
different level there preserves the filter. **Next passage** resumes that
filter in catalog order.

## Navigation

Browser Back and Forward retrace passage visits, including **Next passage**
and choices in the mobile menu. Back closes an open menu first. A selection
replaces that menu entry. The **Lessons** link returns straight to the
existing lesson list. Back from the list leaves the app normally.

Keep the difficulty filter and scroll position when browsing. A new completed
take brings the recap into view on return to Lessons. A return visit opens the
passage ready to practise without restoring recordings or submitting a check.
During a recording, ask before leaving. **Keep recording** stays on the same
take. **Discard recording** releases the microphone and goes to the requested
destination. Discarding and signing out work even if the browser delays
the navigation.

Browser history holds only an opaque key for each visit. After a reload or
account switch, a visit with no matching session data opens a fresh Lessons
list. If the browser drops the oldest entries during a long session, reserve
the earliest remaining entry for Lessons so it stays reachable.

## Session recap

After a completed take, returning to Lessons brings a dismissible recap into
view above the lesson picker. Keep the selected level and the existing catalog
order. **Show recap** restores it. Browsing alone preserves dismissal. A new
completed take brings it back.

Count each passage once and every completed take, including local practice.
Skip cancellations, timeouts and failed starts. Retrying or recovering a check
doesn't add a take. Show up to two distinct words that earned a green highlight
against the first assessed take. Without a gain, describe the sound practised
on a guided take or the passage read. Keep these details in memory for this
tab only. Refreshing, signing out or leaving guest mode clears them. The recap
keeps no recordings, scores or transcripts and sends no analytics.

When a practised sound has another suitable word with a timed example, offer
that word. The link opens its full passage with a teal underline and a
listening cue from CoachFox. The learner controls playback, recording and
checking. Normal lesson entry still starts unmarked. Without a suitable
example, offer to practise the last passage again.

## Daily practice with Pip

This design is for personalized practice after the passage-only MVP.
Pip guides learners through individual sounds and words. CoachFox takes
over when they open a passage.

[![Pip welcomes Sam to a two-minute practice set, then uses a pinwheel to show the airflow at the start of “three”](accentsteps-pip-daily-practice.png)](accentsteps-pip-daily-practice.png)

### What Pip teaches

Pip is a pocket-sized teal book with a red ribbon bookmark and orange
trainers. Each illustration makes one part of pronunciation visible.
For the soft “th” in **three**, the spinning pinwheel shows that air
keeps moving. The words beside it explain where to put your tongue.

> **Feel the air**
> Rest your tongue lightly between your teeth. Let air flow as you start “three”.

Choose a gesture or prop that fits the sound. Keep the written cue useful
on its own, even when the learner can’t see the illustration. Pip models
what to try. Only describe what a learner said when their assessment
supports it.

### From yesterday’s words to a passage

1. **Today’s focus.** Greet the learner above an illustrated landscape
   unfolding from an open book. Show the practice time and explain the
   choice in one sentence. In the mockup, Sam practised **three** and
   **thirty** yesterday. **Thursday** starts with the same sound.
2. **Start practice.** Mark the first two words **Review** and the third
   **New**. Underline the shared sound and let the learner hear each word.
   In practice, show one word at a time, its position in the set and a
   short phrase from the passage, such as “around **three** thirty?”
3. **Listen and retry.** Highlight **th** in orange. Pair **Example** and
   **Your take** with Pip’s cue. The speed control slows only the example.
   **Try again** records locally. Only **Check pronunciation** submits a
   take for assessment. **Next word** moves on without requiring a check.
4. **Try it in a passage.** Link to **Making an appointment** in this
   example. The learner can use all three words to ask about a time.

Keep the cream background, navy serif words, white playback cards and
orange action buttons. Use teal for listening controls and word underlines.

## Everyday English

Each level pairs a story with a practical script. **Ordering coffee** gives
learners practice with “r” and “l”. **Making an appointment** includes the
“th” in “Thursday”, “three” and “thirty”. **Giving a work update** uses
consonant clusters in connected speech, including “first round of tests”
and “next step”.

The three scripts use pre-recorded, AI-generated American English examples.
The illustrations and MP3s ship with the app. If a reading changes, realign
the word boundaries in `passage.ts` against the final audio and listen to the
individual cuts and comparison phrases. Include a listening cue for each
new word when no phoneme information is available.

### Beta check

Let learners choose between the story and the everyday script at their
level. After a week, ask which passage they would use again, which phrase
they tried twice, and whether any example sounded cut short. Collect
written feedback without requesting recordings.

Use the admin’s 30-day practice summary to compare starts with completed
recordings, see how often testers try a take locally or with a focus word,
and check how many testers with a comparison available used **Play both**.
Local and guided retakes can overlap. The counts cover all lessons, so ask
learners which scripts helped them and why.

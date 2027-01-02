import { test } from "node:test"
import assert from "node:assert/strict"
import { initialLanguage, lessonTitle, levelName } from "../src/locale.ts"
import { passages } from "../src/features/practice/passage.ts"
import { fetchFeedback } from "../src/features/practice/feedback.ts"

test("a language link takes precedence over a valid preference, English is the default", () => {
    assert.equal(initialLanguage("ar", "en"), "ar")
    assert.equal(initialLanguage("en", "ar"), "en")
    assert.equal(initialLanguage("unknown", "ar"), "ar")
    assert.equal(initialLanguage(null, "bogus"), "en")
    assert.equal(initialLanguage(null, null), "en")
})

test("all lesson titles and levels have localized labels without changing the assessment passage", () => {
    for (const {title, difficulty, text} of passages) {
        assert.match(lessonTitle(title, "ar"), /\p{Script=Arabic}/u)
        assert.match(levelName(difficulty, "ar"), /\p{Script=Arabic}/u)
        assert.equal(lessonTitle(title, "en"), title)
        assert.equal(levelName(difficulty, "en"), difficulty)
        assert.doesNotMatch(text, /\p{Script=Arabic}/u)
    }
})

test("Arabic feedback requests keep the original English word and sound and handle an older server", async t => {
    const focusWord = { word: "People", accuracy: 68, phonemes: [{ phoneme: "p", accuracy: 33 }] }
    const { signal } = new AbortController()
    let feedback = "أغلق شفتيك ثم افتحهما بسرعة."
    const api = t.mock.method(globalThis, "fetch", async (path, request) => {
        assert.equal(path, "/feedback")
        assert.deepEqual(JSON.parse(request.body), { focusWord, language: "ar" })
        return Response.json({ feedback, weakestPhoneme: focusWord.phonemes[0] })
    })
    assert.deepEqual(await fetchFeedback(focusWord, signal, "ar"), { text: feedback, phoneme: "p" })
    feedback = "Try it slowly."
    assert.equal(await fetchFeedback(focusWord, signal, "ar"), null)
    assert.equal(api.mock.callCount(), 2)
})

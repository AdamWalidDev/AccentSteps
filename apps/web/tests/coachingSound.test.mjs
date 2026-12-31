import assert from "node:assert/strict"
import { test } from "node:test"
import { practicePrompt, retakeCue, soundName, tipText, weakestSound } from "../src/features/practice/coachingSound.ts"
import { listeningCue } from "../src/features/practice/listeningCue.ts"
import { fetchFeedback } from "../src/features/practice/feedback.ts"

const rainy = {word: "rainy", accuracy: 61, phonemes: [
    {phoneme: "ɹ", accuracy: 54}, {phoneme: "eɪ", accuracy: 54}, {phoneme: "n", accuracy: 91},
]}

test("the first minimum matches the feedback service and overrides the word's default cue", () => {
    assert.equal(weakestSound(rainy), "ɹ")
    assert.match(listeningCue("rainy", rainy), /“r” sound at the start of “rainy”/)
    assert.doesNotMatch(listeningCue("rainy", rainy), /“ay”/)
    assert.match(listeningCue("rainy", rainy, "eɪ"), /“ay” sound/)
    assert.match(listeningCue("through", rainy, "θ"), /airflow.*“th”/)
    assert.match(listeningCue("the", rainy, "ð"), /buzz.*“th”/)
})

test("show familiar names for IPA, including length marks and tied affricates", () => {
    assert.equal(practicePrompt("through", "θ"), "Practise the “th” in “through”")
    assert.equal(practicePrompt("city", "s"), "Practise the “s” sound in “city”")
    assert.equal(practicePrompt("rainy", "unknown"), undefined)
    assert.equal(soundName("iː"), "“ee”")
    assert.equal(soundName("t\u0361ʃ"), "“ch”")
    assert.equal(soundName("j"), "“y”")
    assert.equal(soundName(" r "), "“r”")
    assert.equal(tipText("Blend /θ/ into /ɹ/ and/or try it slowly."), "Blend “th” into “r” and/or try it slowly.")
    assert.equal(soundName("unknown"), undefined)
    assert.doesNotMatch(listeningCue("rainy", rainy, "unknown"), /unknown|“ay”|“r”/)
})

test("retakes reuse familiar sounds and fall back to the word alone without a reliable sound", () => {
    assert.equal(retakeCue("through", "θ"), "Focus on the “th” in “through”")
    assert.equal(retakeCue("city", "s"), "Focus on the “s” sound in “city”")
    assert.equal(retakeCue("rainy"), "Focus on “rainy”")
    assert.equal(retakeCue("rainy", "unknown"), "Focus on “rainy”")
})

test("missing and invalid sound scores cannot choose a target or spend a feedback request", async t => {
    t.mock.method(globalThis, "fetch", async () => assert.fail("Unexpected request"))
    for (const phonemes of [undefined, [], [null], [{phoneme: " ", accuracy: 40}],
        ...[NaN, -1, 101].map(accuracy => [...rainy.phonemes, {phoneme: "s", accuracy}])]) {
        const word = {...rainy, phonemes}
        assert.equal(weakestSound(word), undefined)
        assert.equal(await fetchFeedback(word, new AbortController().signal), null)
    }
})

import assert from "node:assert/strict"
import { test } from "node:test"
import { isolate } from "../src/locale.ts"
import { passages } from "../src/features/practice/passage.ts"
import { practicePrompt, retakeCue, soundName, tipText, weakestSound } from "../src/features/practice/coachingSound.ts"
import { articulationCue, exampleCue, listeningCue, sampleTip } from "../src/features/practice/listeningCue.ts"

const people = { word: "People", accuracy: 68, phonemes: [
    { phoneme: "p", accuracy: 54 }, { phoneme: "i", accuracy: 90 }, { phoneme: "p", accuracy: 62 },
    { phoneme: "ə", accuracy: 87 }, { phoneme: "l", accuracy: 87 },
] }

test("every lesson word has a localized listening hint with an isolated English example", () => {
    for (const { exampleWords } of passages) {
        for (const [word] of exampleWords) {
            const hint = exampleCue(word, "ar")
            assert.match(hint, /\p{Script=Arabic}/u, word)
            assert.match(hint, /\u2066[a-z’]+\u2069/i, word)
            assert.doesNotMatch(hint, /المحاولتين|تسجيلك/, word)
        }
    }
})

test("Arabic feedback locates the scored occurrence and offers an actionable guest tip without requests", t => {
    t.mock.method(globalThis, "fetch", async () => assert.fail("Unexpected coaching request"))
    const target = weakestSound(people)
    assert.equal(practicePrompt("People", target, "ar", people), `ركّز على صوت ${isolate("P")} في بداية كلمة ${isolate("People")}`)
    assert.match(sampleTip("People", people, undefined, "ar"), /أغلق شفتيك.*دفعة هواء/)
    const middle = { ...people, phonemes: people.phonemes.with(2, { phoneme: "p", accuracy: 30 }) }
    assert.doesNotMatch(practicePrompt("People", target, "ar", middle), /بداية|نهاية/)
    assert.match(listeningCue("People", people, target, "ar"), /بداية كلمة.*المحاولتين/)
    assert.equal(people.accuracy, 68)
})

test("Arabic sound names, tips and retakes retain the English word, including unknown sounds", () => {
    assert.equal(soundName("iː", "ar"), isolate("ee"))
    assert.notEqual(soundName("θ", "ar"), soundName("ð", "ar"))
    assert.equal(articulationCue("t\u0361ʃ", "ar"), articulationCue("tʃ", "ar"))
    assert.match(articulationCue("ɹ", "ar"), /لسانك/)
    assert.equal(tipText("انطق /p/ في People.", "ar"), `انطق ${isolate("P")} في ${isolate("People")}.`)
    assert.equal(retakeCue("rainy", "unknown", "ar"), `ركّز على كلمة ${isolate("rainy")}`)
    assert.doesNotMatch(listeningCue("rainy", people, "unknown", "ar"), /unknown|ay/)
    assert.equal(sampleTip("rainy", { phonemes: [] }, undefined, "ar"), exampleCue("rainy", "ar"))
})

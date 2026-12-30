import assert from "node:assert/strict"
import { test } from "node:test"
import { comparisonClips } from "../src/features/practice/comparisonClips.ts"
import { listeningCue } from "../src/features/practice/listeningCue.ts"
import { nextPracticeWord, reviewTake, splitPassage } from "../src/features/practice/focusWord.ts"
import { passages } from "../src/features/practice/passage.ts"
import { joinTakes } from "../src/features/practice/wordAudio.ts"

const mountain = passages[1]
const parts = splitPassage(mountain.text)
const through = parts.indexOf("through")
const challenging = parts.indexOf("challenging")

function reading(accuracy, other = 95, step = 200) {
    return mountain.exampleWords.map(([word], i) => ({
        word, startMs: i * step, durationMs: step - 10,
        accuracy: word === "through" ? accuracy : word === "challenging" ? other : 92,
    }))
}

function compare(first, scores, previous = first.matched.get(through).accuracy) {
    return reviewTake(parts, scores, new Blob(["new"]), first, { index: through, accuracy: previous })
}

function clips(review) {
    return comparisonClips(parts, through, review.highlights.get(through), mountain.exampleWords, review.latest, review.first)
}

test("a retake keeps the practised word selected, with the original audio and independent phrase offsets", () => {
    const first = reviewTake(parts, reading(60), new Blob(["first"])).latest
    const second = compare(first, reading(90, 54, 300))
    assert.equal(second.focus, through)
    assert.equal(second.celebrate, through)
    assert.equal(second.improved.has(through), true)
    assert.equal(second.highlights.get(challenging).accuracy, 54)
    assert.deepEqual(clips(second), {
        prefix: "broke ", suffix: " the clouds",
        first: { startMs: 3200, durationMs: 790 },
        latest: { startMs: 4800, durationMs: 1190 },
        example: { startMs: 5985, durationMs: 1305 },
    })
    const third = compare(first, reading(84, 40, 250), 90)
    assert.equal(third.first.audio, first.audio)
    assert.deepEqual(clips(third).first, clips(second).first)
    assert.equal(third.celebrate, undefined)
    assert.equal(third.focus, through)
})

test("two strong readings allow a neutral comparison without a prior target", () => {
    const first = reviewTake(parts, reading(86), new Blob()).latest
    const review = reviewTake(parts, reading(94), new Blob(), first)
    assert.equal(review.focus, through)
    assert.equal(review.allPassed, true)
    assert.equal(review.celebrate, undefined)
    assert.equal(review.improved.size, 0)
    assert.ok(clips(review).first)
})

test("minor changes, tiny crossings and gains below 80 stay neutral and keep the target", () => {
    for (const [before, after] of [[58, 59], [79, 80], [75, 84], [65, 78], [60, 60], [65, 51]]) {
        const first = reviewTake(parts, reading(before), new Blob()).latest
        const review = compare(first, reading(after, 40))
        assert.equal(review.focus, through)
        assert.equal(review.improved.size, 0)
        assert.equal(review.celebrate, undefined)
        assert.ok(clips(review).first)
    }
    const first = reviewTake(parts, reading(70, 63), new Blob()).latest
    const review = compare(first, reading(80, 83))
    assert.deepEqual([...review.improved].sort(), [challenging, through].sort())
    assert.equal(review.celebrate, through)
    assert.equal(compare(first, reading(80), 79).celebrate, undefined)
})

test("never pair a skipped, repeated or untimed target, or a target from the wrong occurrence", () => {
    const first = reviewTake(parts, reading(60), new Blob()).latest
    for (const change of [{errorType: "Omission"}, {errorType: "Insertion"}, {startMs: null}, {durationMs: 0}]) {
        const scores = reading(95, 55)
        Object.assign(scores[17], change)
        const review = compare(first, scores)
        assert.equal(review.celebrate, undefined)
        assert.equal(review.improved.size, 0)
        if (review.focus === through) assert.equal(clips(review).first, null)
        else assert.equal(review.focus, challenging)
    }
    const repeated = reading(98, 50)
    repeated.splice(18, 0, {...repeated[17]})
    const duplicate = compare(first, repeated)
    assert.equal(duplicate.latest.matched.has(through), false)
    assert.equal(duplicate.celebrate, undefined)
    const ambiguous = reviewTake(parts, [{word: "the", accuracy: 80}], new Blob(), first)
    assert.equal(ambiguous.latest.matched.size, 0)
})

test("a partial reading shortens both clips equally without crossing punctuation, insertions or long pauses", () => {
    const first = reviewTake(parts, reading(60), new Blob()).latest
    const isolated = compare(first, [reading(89)[17]])
    assert.equal(clips(isolated).prefix + clips(isolated).suffix, "")
    assert.equal(clips(isolated).example.durationMs, 193)
    const scores = reading(65)
    scores.splice(18, 0, {word: "um", accuracy: 5, errorType: "Insertion"})
    const short = clips(compare(first, scores))
    assert.equal(short.prefix, "The sun broke ")
    assert.equal(short.suffix, "")
    const paused = reading(90)
    for (const score of paused.slice(17)) score.startMs += 2000
    const phrase = clips(compare(first, paused))
    assert.equal(phrase.prefix, "")
    assert.equal(phrase.suffix, " the clouds")
})

test("only a qualifying comparison offers the next low, matched and timed word", () => {
    const first = reviewTake(parts, reading(60), new Blob()).latest
    const latest = reading(91, 62)
    const score = word => latest.find(entry => entry.word === word)
    score("trail").accuracy = 67
    score("broke").accuracy = 50
    score("broke").startMs = null
    latest.push({...score("sun"), accuracy: 45})
    const review = compare(first, latest)
    assert.equal(nextPracticeWord(review, through).index, challenging)
    assert.equal(nextPracticeWord(review, challenging), undefined)
    assert.equal(nextPracticeWord(compare(first, reading(91)), through), undefined)
    assert.equal(nextPracticeWord(compare(first, reading(69, 50)), through), undefined)
})

test("every word in the current lessons has a dedicated listening cue", () => {
    for (const { exampleWords } of passages) {
        for (const [word] of exampleWords) {
            assert.doesNotMatch(listeningCue(word, {}), /Compare its length in each take/, word)
        }
    }
})

test("listening cues offer a concrete sound or location without diagnosing an error", () => {
    assert.match(listeningCue("through", {}), /airflow.*th/)
    assert.match(listeningCue("coast", {phonemes: [{accuracy: 90}, {accuracy: 40}]}), /end of “coast”/)
    assert.match(listeningCue("coast", {}), /vowel/)
})

test("Play both joins the two recordings in order with exactly 400 ms of silence", async () => {
    const first = {samples: Float32Array.of(0.5, 0.25), sampleRate: 16000}
    const latest = {samples: Float32Array.of(-0.75), sampleRate: 16000}
    const both = joinTakes(first, latest)
    assert.equal(both.latestStart, 6402 / 16000)
    const data = new Int16Array(await both.wav.arrayBuffer(), 44)
    assert.deepEqual([...data.slice(0, 2)], [16384, 8192])
    assert.equal(data.length, 6403)
    assert.ok(data.slice(2, -1).every(sample => sample === 0))
    assert.equal(data.at(-1), -24576)
    assert.equal(joinTakes(first, {...latest, sampleRate: 48000}), null)
})

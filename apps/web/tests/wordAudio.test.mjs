import assert from "node:assert/strict"
import { test } from "node:test"
import { exampleTiming, findFocusIndex, splitPassage } from "../src/features/practice/focusWord.ts"
import { passages } from "../src/features/practice/passage.ts"
import { wordSamples, wordWav } from "../src/features/practice/wordAudio.ts"
import { waveformBars } from "../src/features/practice/waveformBars.ts"

test("example timings match the text and are ordered for every passage", () => {
    for (const { text, exampleWords } of passages) {
        const words = text.match(/[a-z]+(?:'[a-z]+)*/gi)
        assert.deepEqual(exampleWords.map(([word]) => word), words)
        let previousEnd = 0
        for (const [word, start, end] of exampleWords) {
            assert.ok(previousEnd <= start && start < end, word)
            previousEnd = end
        }
    }
})

test("a partial reading uses the highlighted occurrence in the example, not the first match", () => {
    const { text, exampleWords } = passages[0]
    const parts = splitPassage(text)
    const scores = ["from", "the", "rain"].map(word => ({ word }))
    const index = findFocusIndex(parts, scores, scores[1])
    const [, startMs, endMs] = exampleWords.at(-2)
    assert.deepEqual(exampleTiming(parts, index, exampleWords), { startMs, durationMs: endMs - startMs })
    assert.equal(exampleTiming(parts, -1, exampleWords), null)
    assert.equal(exampleTiming(parts, index, exampleWords.slice(1)), null)
})

test("word playback uses the absolute offset in the take and fades only the cut edges", () => {
    const rate = 48000
    const take = new Float32Array(rate * 3)
    take.fill(0.75, rate * 2, rate * 2.25)
    const clip = wordSamples(take, rate, { startMs: 2000, durationMs: 250 })
    assert.equal(clip.length, 12000)
    assert.equal(clip[0], 0)
    assert.equal(clip.at(-1), 0)
    assert.equal(clip[200], 0.75)
    assert.equal(clip.at(-201), 0.75)
    assert.equal(take[rate * 2], 0.75)
})

test("missing and invalid timestamps never fall back to playing the entire take", () => {
    const take = new Float32Array(16000)
    for (const timing of [
        {}, { startMs: null, durationMs: 100 }, { startMs: 0, durationMs: 0 },
        { startMs: -1, durationMs: 100 }, { startMs: NaN, durationMs: 1 },
        { startMs: 1000, durationMs: 10 }, { startMs: 900, durationMs: 800 },
    ]) assert.equal(wordSamples(take, 16000, timing), null)
    assert.equal(wordSamples(take, 16000, { startMs: 0, durationMs: 250 }).length, 4000)
    assert.equal(wordSamples(take, 16000, { startMs: 900, durationMs: 105 }).length, 1600)
})

test("waveforms reflect the clip samples and stay finite for silence", () => {
    assert.deepEqual(waveformBars(Float32Array.of(0, 0, 1, -1), 2), [2, 36])
    assert.deepEqual(waveformBars(new Float32Array(1), 3), [2, 2, 2])
})

test("switching words slices independent clips from the same decoded take", () => {
    const samples = new Float32Array(16000)
    samples.fill(0.25, 0, 4000)
    samples.fill(0.75, 8000, 12000)
    const first = wordSamples(samples, 16000, { startMs: 0, durationMs: 250 })
    const second = wordSamples(samples, 16000, { startMs: 500, durationMs: 200 })
    assert.equal(first.length, 4000)
    assert.equal(second.length, 3200)
    assert.equal(first[100], 0.25)
    assert.equal(second[100], 0.75)
    assert.equal(samples[0], 0.25)
    assert.equal(samples[8000], 0.75)
})

test("word WAVs retain the sample rate and clip length with bounded mono PCM", async () => {
    const wav = wordWav(Float32Array.of(-1.5, 0, 0.5, 1.5), 48000)
    const pcm = new DataView(await wav.arrayBuffer())
    assert.equal(wav.type, "audio/wav")
    assert.equal(pcm.byteLength, 44 + 8)
    assert.equal(pcm.getUint16(22, true), 1)
    assert.equal(pcm.getUint32(24, true), 48000)
    assert.equal(pcm.getUint32(40, true), 8)
    assert.deepEqual([44, 46, 48, 50].map(i => pcm.getInt16(i, true)), [-32768, 0, 16384, 32767])
})

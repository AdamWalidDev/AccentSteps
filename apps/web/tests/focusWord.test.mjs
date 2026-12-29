import assert from "node:assert/strict"
import { test } from "node:test"
import { exampleTiming, findFocusIndex, getWordHighlights, splitPassage } from "../src/features/practice/focusWord.ts"

function highlight(passage, spoken, focusIndex) {
    const parts = splitPassage(passage)
    const scores = spoken.split(" ").map(word => ({ word }))
    const index = findFocusIndex(parts, scores, scores[focusIndex])
    if (index !== -1) parts[index] = "[" + parts[index] + "]"
    return parts.join("")
}

test("reading only the last sentence of A rainy day highlights the final 'the'", () => {
    const start = "It was a rainy day. The streets were wet and the sky was gray. "
    const end = "People hurried to find shelter from the rain."
    assert.equal(highlight(start + end, "people hurried to find shelter from the rain", 6),
        start + "People hurried to find shelter from [the] rain.")
})

test("uses words after the focus when the recording starts mid-passage", () => {
    assert.equal(highlight("The streets and the sky.", "the sky", 0), "The streets and [the] sky.")
})

test("uses words before the focus when the recording stops early", () => {
    assert.equal(highlight("The streets and the sky.", "streets and the", 2), "The streets and [the] sky.")
})

test("handles a skipped word and an extra spoken word near the focus", () => {
    const passage = "The road was busy. We took the train home."
    assert.equal(highlight(passage, "we uh took the home", 3), "The road was busy. We took [the] train home.")
})

test("keeps capitalization, spacing and punctuation when a word repeats", () => {
    assert.equal(highlight("Rain,  rain!", "rain rain", 1), "Rain,  [rain]!")
    assert.equal(highlight("Rain,  rain!", "rain rain", 0), "[Rain],  rain!")
})

test("leaves ambiguous or missing words unmarked", () => {
    const passage = "The streets and the sky."
    assert.equal(highlight(passage, "the", 0), passage)
    assert.equal(highlight(passage, "rain", 0), passage)
    assert.equal(findFocusIndex(splitPassage(passage), []), -1)
})

test("only scores below 80 are highlighted and the weakest matched word is selected first", () => {
    const parts = splitPassage("It was a rainy day.")
    const scores = [
        { word: "it", accuracy: 80 }, { word: "was", accuracy: 79.9 },
        { word: "a", accuracy: 90 }, { word: "rainy", accuracy: 0 },
        { word: "day", accuracy: 63 },
    ]
    const { highlights, weakestIndex } = getWordHighlights(parts, scores)
    assert.deepEqual([...highlights.keys()].map(index => parts[index]), ["was", "rainy", "day"])
    assert.equal(highlights.get(weakestIndex), scores[3])
})

test("repeated words keep their own scores and matching take and example audio", () => {
    const parts = splitPassage("Rain,  rain!")
    const scores = [
        { word: "rain", accuracy: 53, startMs: 120, durationMs: 300 },
        { word: "rain", accuracy: 61, startMs: 610, durationMs: 360 },
    ]
    const examples = [["Rain", 0, 340], ["rain", 455, 820]]
    const { highlights } = getWordHighlights(parts, scores)
    assert.equal(highlights.get(0), scores[0])
    assert.equal(highlights.get(2), scores[1])
    assert.deepEqual(exampleTiming(parts, 0, examples), { startMs: 0, durationMs: 340 })
    assert.deepEqual(exampleTiming(parts, 2, examples), { startMs: 455, durationMs: 365 })
})

test("high scores still provide context for repeated words and unmatched scores do not hide valid highlights", () => {
    const parts = splitPassage("The streets and the sky.")
    const scores = [
        { word: "um", accuracy: 9 }, { word: "the", accuracy: 56 }, { word: "sky", accuracy: 95 },
    ]
    const { highlights, weakestIndex } = getWordHighlights(parts, scores)
    assert.deepEqual([...highlights.keys()], [6])
    assert.equal(weakestIndex, 6)
    assert.equal(getWordHighlights(parts, [scores[1]]).highlights.size, 0)
})

test("no highlight or default selection when every score is 80 or better or there is no assessment", () => {
    const parts = splitPassage("Rain falls.")
    const scores = [{ word: "rain", accuracy: 80 }, { word: "falls", accuracy: 97 }]
    for (const take of [scores, []]) {
        const { highlights, weakestIndex, allPassed } = getWordHighlights(parts, take)
        assert.equal(highlights.size, 0)
        assert.equal(weakestIndex, -1)
        assert.equal(allPassed, take.length > 0)
    }
})

test("an extra reading of a single passage word keeps its lowest score", () => {
    const parts = splitPassage("Rain falls.")
    const scores = [39, 67, 45].map(accuracy => ({ word: "rain", accuracy }))
    const { highlights, weakestIndex } = getWordHighlights(parts, scores)
    assert.equal(highlights.size, 1)
    assert.equal(highlights.get(weakestIndex), scores[0])
})

test("the selected word can improve even when it leaves the review list", () => {
    const parts = splitPassage("The streets were wet.")
    const previous = { index: 2, accuracy: 62 }
    const streets = { word: "streets", accuracy: 89 }
    const passed = getWordHighlights(parts, [streets], previous)
    assert.deepEqual(passed.improvement, { ...previous, score: streets })
    assert.equal(passed.allPassed, true)
    assert.equal(passed.highlights.size, 0)
    assert.equal(passed.weakestIndex, -1)

    const mixed = getWordHighlights(parts, [streets, { word: "wet", accuracy: 53 }], previous)
    assert.equal(mixed.improvement.score, streets)
    assert.equal(parts[mixed.weakestIndex], "wet")
    assert.equal(mixed.allPassed, false)
})

test("a better score below the threshold still receives coaching", () => {
    const parts = splitPassage("Rain falls.")
    const scores = [92, 75].map(accuracy => ({ word: "rain", accuracy }))
    const result = getWordHighlights(parts, scores, { index: 0, accuracy: 60 })
    assert.equal(result.improvement.score, scores[1])
    assert.equal(result.highlights.get(result.weakestIndex), result.improvement.score)
})

test("progress is tied to the same unambiguous occurrence in the passage", () => {
    const parts = splitPassage("The streets and the sky.")
    const previous = { index: 6, accuracy: 66 }
    const the = { word: "the", accuracy: 90 }
    const other = { word: "streets", accuracy: 90 }
    assert.equal(getWordHighlights(parts, [the, other], previous).improvement, undefined)
    assert.equal(getWordHighlights(parts, [the], previous).improvement, undefined)
    const match = getWordHighlights(parts, [the, { word: "sky", accuracy: 55 }], previous)
    assert.equal(match.improvement.score, the)
})

test("no progress claim on missing, unchanged, worse or invalid evidence", () => {
    const parts = splitPassage("Rain falls.")
    const previous = { index: 0, accuracy: 62 }
    const none = [[], [{ word: "rain", accuracy: 99, errorType: "Omission" }],
        [{ word: "rain", accuracy: 96, errorType: "Insertion" }], [{ word: "sun", accuracy: 97 }],
        ...[62, 33, -1, 150, NaN, Infinity].map(accuracy => [{ word: "rain", accuracy }])]
    for (const scores of none) {
        const result = getWordHighlights(parts, scores, previous)
        assert.equal(result.improvement, undefined)
        assert.equal(result.allPassed, false)
    }
    assert.equal(getWordHighlights(parts, [{ word: "rain", accuracy: 89 }]).improvement, undefined)
})

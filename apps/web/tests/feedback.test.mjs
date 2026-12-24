import assert from "node:assert/strict"
import { test } from "node:test"
import { FeedbackLimitError, fetchFeedback } from "../src/features/practice/feedback.ts"

const focusWord = {
    word: "three", accuracy: 64, errorType: "Mispronunciation",
    phonemes: [{ phoneme: "θ", accuracy: 32 }, { phoneme: "ɹ", accuracy: 88 }],
}

test("sends the scored word and returns the coach's tip with the matching sound", async t => {
    const tip = "Let air flow between your tongue and teeth."
    const { signal } = new AbortController()
    const request = t.mock.method(globalThis, "fetch", async () => Response.json({
        word: "three", accuracy: 64, weakestPhoneme: focusWord.phonemes[0], feedback: tip,
    }))

    assert.deepEqual(await fetchFeedback(focusWord, signal), { text: tip, phoneme: "θ" })
    assert.equal(request.mock.callCount(), 1)
    const [url, options] = request.mock.calls[0].arguments
    assert.equal(url, "/feedback")
    assert.equal(options.method, "POST")
    assert.equal(options.headers["Content-Type"], "application/json")
    assert.deepEqual(JSON.parse(options.body), { focusWord })
    assert.equal(options.signal, signal)
})

test("skips the request when there are no sound scores", async t => {
    const request = t.mock.method(globalThis, "fetch", async () => assert.fail("Unexpected request"))
    assert.equal(await fetchFeedback({ ...focusWord, phonemes: [] }, new AbortController().signal), null)
    assert.equal(request.mock.callCount(), 0)
})

test("a missing or blank tip leaves the score available", async t => {
    let feedback = null
    t.mock.method(globalThis, "fetch", async () => Response.json({ feedback }))
    const { signal } = new AbortController()
    assert.equal(await fetchFeedback(focusWord, signal), null)
    feedback = "   "
    assert.equal(await fetchFeedback(focusWord, signal), null)
})

test("429 signals the daily limit separately from retryable feedback errors", async t => {
    const request = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 429 }))
    await assert.rejects(fetchFeedback(focusWord, new AbortController().signal), FeedbackLimitError)
    assert.equal(request.mock.callCount(), 1)
})

test("failed requests and malformed responses can be retried", async t => {
    const request = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }))
    const { signal } = new AbortController()
    await assert.rejects(fetchFeedback(focusWord, signal), /503/)
    request.mock.mockImplementation(async () => Response.json({}))
    await assert.rejects(fetchFeedback(focusWord, signal), /Invalid feedback/)
})

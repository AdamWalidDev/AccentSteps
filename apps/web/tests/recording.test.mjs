import assert from "node:assert/strict"
import { mock, test } from "node:test"
import { startRecording, requestAssessment } from "../src/features/practice/recording.ts"

function capture() {
    const track = { stop: mock.fn() }
    const recorder = Object.assign(new EventTarget(), {
        mimeType: "audio/webm",
        stream: { getTracks: () => [track] },
        start() { this.state = "recording" },
        stop() { this.state = "inactive" },
    })
    const complete = mock.fn()
    const take = startRecording(recorder, complete)
    function chunk(text) {
        const data = new Blob([text], { type: "audio/webm;codecs=opus" })
        recorder.dispatchEvent(Object.assign(new Event("dataavailable"), { data }))
    }
    return { recorder, track, complete, take, chunk }
}

test("stopping finishes one take only after the recorder delivers the last chunk", async () => {
    const { recorder, track, complete, take, chunk } = capture()
    chunk("first")
    take.stop()
    take.stop()
    assert.equal(complete.mock.callCount(), 0)
    chunk("")
    chunk("last")
    recorder.dispatchEvent(new Event("stop"))
    recorder.dispatchEvent(new Event("stop"))
    assert.equal(track.stop.mock.callCount(), 1)
    assert.equal(complete.mock.callCount(), 1)
    const [audio] = complete.mock.calls[0].arguments
    assert.equal(audio.type, "audio/webm;codecs=opus")
    assert.equal(await audio.text(), "firstlast")
})

test("discarding a take releases the microphone and ignores late recording events", () => {
    const { recorder, track, complete, take, chunk } = capture()
    take.discard()
    chunk("discarded")
    recorder.dispatchEvent(new Event("stop"))
    assert.equal(complete.mock.callCount(), 0)
    assert.equal(track.stop.mock.callCount(), 1)
})

test("empty, interrupted and failed recordings never supply audio for assessment", () => {
    for (const reason of ["empty", "interrupted", "error"]) {
        const { recorder, track, complete, take, chunk } = capture()
        if (reason !== "interrupted") take.stop()
        if (reason === "error") recorder.dispatchEvent(new Event("error"))
        chunk(reason === "empty" ? "" : "incomplete")
        recorder.dispatchEvent(new Event("stop"))
        assert.equal(track.stop.mock.callCount(), 1)
        assert.equal(complete.mock.callCount(), 1)
        assert.equal(complete.mock.calls[0].arguments[0], null)
    }
})

test("assessment sends the completed take and passage once with the antiforgery token", async t => {
    const { signal } = new AbortController()
    const result = { message: "Scored", assessment: { words: [{ word: "Rain", accuracy: 68 }] } }
    const request = t.mock.method(globalThis, "fetch", async url =>
        Response.json(url === "/antiforgery-token" ? { token: "test-token" } : result))
    const audio = new Blob(["take"], { type: "audio/webm" })
    assert.deepEqual(await requestAssessment(audio, "Rain falls.", signal), result)
    assert.equal(request.mock.callCount(), 2)
    const [token, upload] = request.mock.calls.map(call => call.arguments)
    assert.equal(token[0], "/antiforgery-token")
    assert.equal(token[1].signal, signal)
    assert.equal(upload[0], "/recordings")
    assert.equal(upload[1].method, "POST")
    assert.equal(upload[1].signal, signal)
    assert.equal(upload[1].headers.RequestVerificationToken, "test-token")
    assert.equal(upload[1].body.get("passage"), "Rain falls.")
    assert.equal(await upload[1].body.get("audio").text(), "take")
})

test("a 429 response explains the daily limit without offering a retry", async t => {
    t.mock.method(globalThis, "fetch", async url => {
        if (url === "/antiforgery-token") return Response.json({ token: "test-token" })
        assert.equal(url, "/recordings")
        return new Response(null, { status: 429 })
    })

    const result = await requestAssessment(new Blob(["take"]), "Rain falls.", new AbortController().signal)
    assert.match(result.message, /10 pronunciation checks/)
    assert.match(result.message, /midnight UTC/)
    assert.equal(result.assessment, null)
    assert.equal(result.canRetry, false)
})

test("a failed token request never sends audio", async t => {
    const request = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }))
    await assert.rejects(requestAssessment(new Blob(["take"]), "Rain falls.", new AbortController().signal))
    assert.equal(request.mock.callCount(), 1)
})

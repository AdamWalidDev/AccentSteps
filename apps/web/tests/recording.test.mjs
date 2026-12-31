import assert from "node:assert/strict"
import { mock, test } from "node:test"
import { prefetchToken, startRecording, requestAssessment } from "../src/features/practice/recording.ts"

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
    assert.deepEqual(await requestAssessment(audio, "Rain falls.", signal), { ...result, accepted: true })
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

test("the 60 second limit stops once, preserves playback and marks the take as local", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] })
    const { recorder, track, complete, take, chunk } = capture()
    t.mock.timers.tick(59_999)
    assert.equal(recorder.state, "recording")
    t.mock.timers.tick(1)
    assert.equal(recorder.state, "inactive")
    take.stop()
    chunk("last")
    recorder.dispatchEvent(new Event("stop"))
    assert.equal(track.stop.mock.callCount(), 1)
    assert.equal(complete.mock.callCount(), 1)
    const [audio, timedOut] = complete.mock.calls[0].arguments
    assert.equal(timedOut, true)
    assert.equal(await audio.text(), "last")
})

test("manual stop cancels the recording deadline even if the last chunk is late", t => {
    t.mock.timers.enable({ apis: ["setTimeout"] })
    const { recorder, complete, take, chunk } = capture()
    take.stop()
    t.mock.timers.tick(60_000)
    chunk("take")
    recorder.dispatchEvent(new Event("stop"))
    assert.equal(complete.mock.calls[0].arguments[1], false)
})

test("oversized clips stay local, and server limits suggest recording again", async t => {
    const { signal } = new AbortController()
    const maxBytes = 5 * 1024 * 1024
    const upload = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 413 }))
    const big = await requestAssessment(new Blob([new Uint8Array(maxBytes + 1)]), "Test", signal)
    assert.equal(upload.mock.callCount(), 0)
    assert.match(big.message, /5 MiB/)
    const exact = await requestAssessment(new Blob([new Uint8Array(maxBytes)]), "Test", signal, Promise.resolve("token"))
    assert.equal(upload.mock.callCount(), 1)
    assert.deepEqual(exact, big)
    upload.mock.mockImplementation(async () => new Response(null, { status: 422 }))
    const long = await requestAssessment(new Blob(["take"]), "Test", signal, Promise.resolve("token"))
    assert.match(long.message, /60 seconds/)
    assert.equal(long.canRetry, false)
})

test("a 429 response explains the daily limit without offering a retry", async t => {
    t.mock.method(globalThis, "fetch", async url => {
        if (url === "/antiforgery-token") return Response.json({ token: "test-token" })
        assert.equal(url, "/recordings")
        return new Response(null, { status: 429 })
    })

    const result = await requestAssessment(new Blob(["take"]), "Rain falls.", new AbortController().signal)
    assert.equal(result.exhausted, true)
    assert.ok(!result.accepted)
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

test("checking while the token is pending reuses the request and uploads only once", async t => {
    const { signal } = new AbortController()
    const token = Promise.withResolvers()
    const request = t.mock.method(globalThis, "fetch", async url =>
        url === "/antiforgery-token" ? token.promise : Response.json({ message: "Done" }))
    const pending = prefetchToken(signal)
    assert.equal(request.mock.callCount(), 1)
    const result = requestAssessment(new Blob(["take"]), "Rain falls.", signal, pending)
    token.resolve(Response.json({ token: "prepared" }))
    await result
    assert.deepEqual(request.mock.calls.map(call => call.arguments[0]), ["/antiforgery-token", "/recordings"])
    assert.equal(request.mock.calls[1].arguments[1].headers.RequestVerificationToken, "prepared")
})

test("a failed prefetch retries the token on check without duplicating assessment", async t => {
    const { signal } = new AbortController()
    const urls = []
    t.mock.method(globalThis, "fetch", async url => {
        urls.push(url)
        if (urls.length === 1) throw new Error("Offline")
        return Response.json(url === "/antiforgery-token" ? { token: "fresh" } : { message: "Done" })
    })
    const pending = prefetchToken(signal)
    await requestAssessment(new Blob(["take"]), "Rain falls.", signal, pending)
    assert.deepEqual(urls, ["/antiforgery-token", "/antiforgery-token", "/recordings"])
})

test("discarding a take prevents a token retry or upload", async t => {
    const controller = new AbortController()
    const request = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }))
    const pending = prefetchToken(controller.signal)
    controller.abort()
    await assert.rejects(requestAssessment(new Blob(["take"]), "Rain falls.", controller.signal, pending),
        { name: "AbortError" })
    assert.equal(request.mock.callCount(), 1)
})

import assert from "node:assert/strict"
import { mock, test } from "node:test"
import { prefetchToken, startRecording, requestAssessment } from "../src/features/practice/recording.ts"

const check = { takeId: crypto.randomUUID(), action: "check" }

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
    assert.deepEqual(await requestAssessment(audio, "Rain falls.", signal, check), { ...result, accepted: true })
    assert.equal(request.mock.callCount(), 2)
    const [token, upload] = request.mock.calls.map(call => call.arguments)
    assert.equal(token[0], "/antiforgery-token")
    assert.equal(token[1].signal, signal)
    assert.equal(upload[0], "/recordings")
    assert.equal(upload[1].method, "POST")
    assert.equal(upload[1].signal, signal)
    assert.equal(upload[1].headers.RequestVerificationToken, "test-token")
    assert.equal(upload[1].body.get("takeId"), check.takeId)
    assert.equal(upload[1].body.get("utcOffsetMinutes"), String(-new Date().getTimezoneOffset()))
    assert.equal(upload[1].body.has("retry"), false)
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
    const big = await requestAssessment(new Blob([new Uint8Array(maxBytes + 1)]), "Test", signal, check)
    assert.equal(upload.mock.callCount(), 0)
    assert.match(big.message, /5 MiB/)
    const exact = await requestAssessment(new Blob([new Uint8Array(maxBytes)]), "Test", signal, { ...check, token: Promise.resolve("token") })
    assert.equal(upload.mock.callCount(), 1)
    assert.deepEqual(exact, big)
    upload.mock.mockImplementation(async () => new Response(null, { status: 422 }))
    const long = await requestAssessment(new Blob(["take"]), "Test", signal, { ...check, token: Promise.resolve("token") })
    assert.match(long.message, /60 seconds/)
    assert.equal(long.canRetry, false)
})

test("a 429 response explains the daily limit without offering a retry", async t => {
    t.mock.method(globalThis, "fetch", async url => {
        if (url === "/antiforgery-token") return Response.json({ token: "test-token" })
        assert.equal(url, "/recordings")
        return new Response(null, { status: 429 })
    })

    const result = await requestAssessment(new Blob(["take"]), "Rain falls.", new AbortController().signal, check)
    assert.equal(result.exhausted, true)
    assert.ok(!result.accepted)
    assert.match(result.message, /10 pronunciation checks/)
    assert.match(result.message, /midnight UTC/)
    assert.equal(result.assessment, null)
    assert.equal(result.canRetry, false)
})

test("a failed token request never sends audio", async t => {
    const request = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }))
    await assert.rejects(requestAssessment(new Blob(["take"]), "Rain falls.", new AbortController().signal, check))
    assert.equal(request.mock.callCount(), 1)
})

test("checking while the token is pending reuses the request and uploads only once", async t => {
    const { signal } = new AbortController()
    const token = Promise.withResolvers()
    const request = t.mock.method(globalThis, "fetch", async url =>
        url === "/antiforgery-token" ? token.promise : Response.json({ message: "Done" }))
    const pending = prefetchToken(signal)
    assert.equal(request.mock.callCount(), 1)
    const result = requestAssessment(new Blob(["take"]), "Rain falls.", signal, { ...check, token: pending })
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
    await requestAssessment(new Blob(["take"]), "Rain falls.", signal, { ...check, token: pending })
    assert.deepEqual(urls, ["/antiforgery-token", "/antiforgery-token", "/recordings"])
})

test("discarding a take prevents a token retry or upload", async t => {
    const controller = new AbortController()
    const request = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }))
    const pending = prefetchToken(controller.signal)
    controller.abort()
    await assert.rejects(requestAssessment(new Blob(["take"]), "Rain falls.", controller.signal, { ...check, token: pending }),
        { name: "AbortError" })
    assert.equal(request.mock.callCount(), 1)
})

test("recovery reads only this take, never resubmits and treats an expired result as final", async t => {
    const { signal } = new AbortController()
    const audio = new Blob(["take"])
    const recover = { ...check, action: "recover" }
    const request = t.mock.method(globalThis, "fetch", async (url, options) => {
        assert.equal(url, "/recordings/" + check.takeId)
        assert.deepEqual(options, { signal, cache: "no-store" })
        return new Response(null, { status: 410 })
    })
    const expired = await requestAssessment(audio, "Test", signal, recover)
    assert.equal(expired.accepted, true)
    assert.equal(expired.next, undefined)
    assert.match(expired.message, /no longer available/)
    assert.equal(request.mock.callCount(), 1)
    request.mock.mockImplementation(async () => { throw new Error("Offline") })
    const offline = await requestAssessment(audio, "Test", signal, recover)
    assert.equal(offline.next, "recover")
    assert.ok(!offline.accepted)
})

test("a conflicting upload or a dropped response never offers a second paid check", async t => {
    const { signal } = new AbortController()
    const audio = new Blob(["take"])
    const prepared = { ...check, token: Promise.resolve("prepared") }
    const request = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 409 }))
    const conflict = await requestAssessment(audio, "Test", signal, prepared)
    assert.equal(conflict.next, undefined)
    assert.ok(!conflict.accepted)
    request.mock.mockImplementation(async () => new Response('{"assessment":'))
    const interrupted = await requestAssessment(audio, "Test", signal, prepared)
    assert.equal(interrupted.next, "recover")
    assert.ok(!interrupted.accepted)
    assert.equal(request.mock.callCount(), 2)
})

import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { createServer, request } from "node:http"
import { join, resolve } from "node:path"
import test from "node:test"
import { browser, createTestDatabase, signInTester, startApi } from "./testApi.mjs"

const api = resolve(import.meta.dirname, "../src/AccentSteps.Api")
const executable = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg"
const local = join(api, ".tools", executable)
const ffmpeg = process.env.FFmpeg__Path || (existsSync(local) ? local : executable)

function shortRecording(frequency = 440) {
    return execFileSync(ffmpeg, [
        "-loglevel", "error", "-f", "lavfi", "-i", `sine=frequency=${frequency}:duration=0.3`,
        "-ac", "2", "-ar", "48000", "-c:a", "libopus", "-f", "webm", "pipe:1",
    ], { windowsHide: true })
}

function recordingBody(bytes, passage, type = "audio/webm;codecs=opus") {
    const body = new FormData()
    body.append("audio", new Blob([bytes], { type }), "recording")
    body.append("passage", passage)
    return body
}

test("POST /recordings enforces size and duration before charging quota and cleans up audio", { timeout: 120000 }, async t => {
    const webm = shortRecording()
    const root = mkdtempSync(join(api, "obj/recordings-test-"))
    const recordings = join(root, "Recordings")
    const existing = join(recordings, "existing-take")
    mkdirSync(existing, { recursive: true })
    writeFileSync(join(existing, "audio.webm"), webm)

    t.after(() => rmSync(root, { recursive: true, maxRetries: 3 }))
    const { url, admin, scalar } = await startApi(t, { root, ffmpeg })
    const owner = browser(url)
    assert.equal((await owner("/auth/login", admin)).status, 200)
    const cookies = new Map()
    const tester = await signInTester(url, owner, "recordings@example.invalid", cookies)
    const upload = (bytes, passage, type) => tester("/recordings", recordingBody(bytes, passage, type))

    const passage = "We went for a walk."
    assert.equal((await browser(url)("/recordings", recordingBody(webm, passage), false)).status, 401)
    assert.equal((await tester("/recordings", recordingBody(webm, passage), false)).status, 400)
    assert.equal((await upload(webm, " ")).status, 400)
    assert.equal((await upload(Buffer.alloc(0), passage)).status, 400)
    assert.equal((await upload(webm, passage, "text/plain")).status, 415)
    assert.equal((await upload("corrupted audio", passage)).status, 400)
    const maxBytes = 5 * 1024 * 1024
    assert.equal((await upload(Buffer.alloc(maxBytes + 1), passage)).status, 413)
    // Wait for the server's decision before sending a body. An eager multi-MiB
    // fetch can hit a closed socket instead of surfacing Kestrel's early 413.
    const { token } = await (await tester("/antiforgery-token")).json()
    const oversized = request(url + "/recordings", {
        method: "POST",
        headers: {
            Cookie: [...cookies.values()].join("; "), RequestVerificationToken: token,
            "Content-Type": "multipart/form-data; boundary=example",
            "Content-Length": maxBytes + 128 * 1024, Expect: "100-continue",
        },
    })
    oversized.on("continue", () => oversized.destroy(new Error("Oversized upload accepted")))
    const [rejection] = await once(oversized, "response")
    rejection.resume()
    oversized.end()
    assert.equal(rejection.statusCode, 413)
    // A long compressed recording fits the byte limit. Check decoded samples as well.
    const tone = seconds => execFileSync(ffmpeg, [
        "-loglevel", "error", "-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`,
        "-ar", "48000", "-c:a", "libopus", "-b:a", "24k", "-f", "webm", "pipe:1",
    ], { windowsHide: true })
    const tooLong = tone(61)
    assert.ok(tooLong.length < maxBytes)
    assert.equal((await upload(tooLong, passage)).status, 422)
    assert.equal(scalar('SELECT count(*) FROM "DailyRecordingUsages"'), "0")
    assert.equal((await upload(tone(60), passage)).status, 200)
    assert.equal(scalar('SELECT "RecordingCount" FROM "DailyRecordingUsages"'), "1")
    assert.deepEqual(readdirSync(recordings), ["existing-take"])

    const result = await upload(webm, passage)
    assert.equal(result.status, 200)
    const { recordingId, bytes, message, assessment, canRetry } = await result.json()
    assert.equal(bytes, webm.length)
    assert.equal(assessment, null)
    assert.equal(canRetry, true)
    assert.match(message, /assessment is unavailable/i)
    assert.doesNotMatch(message, /saved/i)
    assert.ok(recordingId)
    assert.deepEqual(readdirSync(recordings), ["existing-take"])
    assert.deepEqual(readFileSync(join(existing, "audio.webm")), webm)
})

test("POST /recordings allows ten daily takes per tester even with concurrent uploads", { timeout: 120000 }, async t => {
    const root = mkdtempSync(join(api, "obj/recording-quota-test-"))
    t.after(() => rmSync(root, { recursive: true, maxRetries: 3 }))
    const { url, admin, scalar } = await startApi(t, { root, ffmpeg })
    const owner = browser(url)
    assert.equal((await owner("/auth/login", admin)).status, 200)
    const first = await signInTester(url, owner, "first@example.invalid")
    const second = await signInTester(url, owner, "second@example.invalid")
    const audio = shortRecording()
    const upload = async account =>
        (await account("/recordings", recordingBody(audio, "A rainy day."))).status

    const remaining = async account => {
        const response = await account("/recordings/usage")
        assert.equal(response.status, 200)
        assert.match(response.headers.get("cache-control"), /no-store/)
        return (await response.json()).remaining
    }
    assert.equal((await browser(url)("/recordings/usage")).status, 401)
    assert.equal(await remaining(owner), null, "admins are exempt")
    assert.equal(await remaining(first), 10)
    assert.equal(await remaining(first), 10, "reading usage never reserves a check")
    for (let i = 1; i <= 9; i++) assert.equal(await upload(first), 200, "Take " + i)
    assert.equal(await remaining(first), 1)
    // Only one of the simultaneous requests can reserve the last daily slot.
    const burst = await Promise.all([upload(first), upload(first), upload(first)])
    assert.deepEqual(burst.sort(), [200, 429, 429])
    assert.equal(await upload(first), 429)
    assert.equal(await upload(second), 200)
    assert.equal(await upload(owner), 200)
    assert.equal(await remaining(first), 0)
    assert.equal(await remaining(second), 9)
    const counts = scalar('SELECT "RecordingCount" FROM "DailyRecordingUsages" ORDER BY 1')
    assert.deepEqual(counts.split(/\s+/).map(Number), [1, 10])
    assert.deepEqual(readdirSync(join(root, "Recordings")), [])
})

test("a disconnect after reservation preserves the scored result and calls speech only once", { timeout: 120000 }, async t => {
    const { env, run } = await createTestDatabase(t)
    const probe = resolve(import.meta.dirname, "RecordingRecovery.cs")
    run("dotnet", ["run", "-c", "Release", "-p:BuildProjectReferences=false", "--file", probe], {
        env: { ...env, CHECK_TEST_DATABASE: env.ConnectionStrings__DefaultConnection },
        timeout: 90000,
    })
})

test("an interrupted last check can be recovered and retried once without consuming another", { timeout: 120000 }, async t => {
    const root = mkdtempSync(join(api, "obj/check-recovery-"))
    t.after(() => rmSync(root, { recursive: true, maxRetries: 3 }))
    const { url, admin, launch, scalar, stop } = await startApi(t, { root, ffmpeg })
    const owner = browser(url)
    assert.equal((await owner("/auth/login", admin)).status, 200)
    const cookies = new Map()
    const first = await signInTester(url, owner, "first@example.invalid", cookies)
    const second = await signInTester(url, owner, "second@example.invalid")
    const webm = shortRecording()
    const takeId = randomUUID()
    const path = "/recordings/" + takeId
    function take({ id = takeId, audio = webm, passage = "A rainy day.", retry = false } = {}) {
        const form = recordingBody(audio, passage)
        form.append("takeId", id)
        if (retry) form.append("retry", "true")
        return form
    }
    const balance = async account => (await (await account("/recordings/usage")).json()).remaining
    const receiptCount = () => scalar('SELECT count(*) FROM "RecordingChecks"')
    assert.equal((await browser(url)(path)).status, 401)
    assert.equal((await first(path)).status, 404)
    assert.equal((await first("/recordings", take(), false)).status, 400)
    assert.equal((await first("/recordings", take({ id: "invalid" }))).status, 400)
    const invalidOffset = take()
    invalidOffset.append("utcOffsetMinutes", "841")
    assert.equal((await first("/recordings", invalidOffset)).status, 400)
    assert.equal((await first("/recordings", take({ audio: "invalid" }))).status, 400)
    assert.equal((await first("/recordings", take({ retry: true }))).status, 410)
    assert.equal(receiptCount(), "0")
    assert.equal(await balance(first), 10)
    scalar(`INSERT INTO "DailyRecordingUsages" ("UserId", "UsageDate", "RecordingCount")
        SELECT "Id", CURRENT_DATE, 9 FROM "AspNetUsers" WHERE "Email" = 'first@example.invalid'`)

    // Simultaneous copies can see a pending response, or the very same completed result.
    const burst = async retry => {
        const responses = await Promise.all([1, 2, 3].map(() => first("/recordings", take({ retry }))))
        assert.ok(responses.every(r => r.status === 200 || r.status === 202))
        const results = await Promise.all(responses.filter(r => r.status === 200).map(r => r.json()))
        assert.ok(results.length > 0)
        for (const result of results) assert.deepEqual(result, results[0])
        return results[0]
    }
    const original = await burst(false)
    assert.equal(original.canRetry, true, "speech credentials are disabled")
    assert.match(original.message, /one check used/i)
    assert.equal(await balance(first), 0)
    assert.equal(receiptCount(), "1")
    const recovered = await first(path)
    assert.equal(recovered.status, 200)
    assert.match(recovered.headers.get("cache-control"), /no-store/)
    assert.deepEqual(await recovered.json(), original)
    assert.deepEqual(await (await first("/recordings", take())).json(), original)
    assert.equal((await first("/recordings", take({ id: randomUUID() }))).status, 429)
    assert.equal(receiptCount(), "1", "denied uploads leave no receipt")
    assert.equal((await first("/recordings", take({ passage: "Something else." }))).status, 409)
    assert.equal((await first("/recordings", take({ audio: shortRecording(880), retry: true }))).status, 409)
    assert.equal((await second(path)).status, 404)
    assert.equal((await owner(path)).status, 404)
    const retried = await burst(true)
    assert.notEqual(retried.recordingId, original.recordingId)
    assert.equal(retried.canRetry, false)
    assert.match(retried.message, /no extra check/i)
    assert.deepEqual(await (await first(path)).json(), retried)
    assert.deepEqual(await (await first("/recordings", take({ retry: true }))).json(), retried)
    assert.equal(await balance(first), 0)
    assert.equal((await second("/recordings", take())).status, 200)
    assert.equal(await balance(second), 9)
    assert.equal(receiptCount(), "2")
    assert.equal(scalar('SELECT count(*) FROM "WordAssessments"'), "0", "failed checks leave no word history")
    assert.equal(scalar('SELECT count(*) FROM "WordProgress"'), "0")
    assert.deepEqual(readdirSync(join(root, "Recordings")), [])

    // A restart drops the scores, but even with a refreshed allowance the same ID cannot spend again.
    await stop()
    const restarted = browser((await launch()).url, cookies)
    scalar('UPDATE "DailyRecordingUsages" SET "RecordingCount" = 1')
    assert.equal((await restarted(path)).status, 410)
    assert.equal((await restarted("/recordings", take())).status, 410)
    assert.equal((await restarted("/recordings", take({ retry: true }))).status, 410)
    assert.equal(await balance(restarted), 9)
    scalar(`UPDATE "RecordingChecks" SET "CreatedAt" = now() - interval '25 hours'`)
    assert.equal((await restarted("/recordings", take({ id: randomUUID() }))).status, 200)
    assert.equal(receiptCount(), "1")
    assert.equal((await restarted(path)).status, 404)
    scalar(`DELETE FROM "AspNetUsers" WHERE "Email" = 'first@example.invalid'`)
    assert.equal(receiptCount(), "0")
})

test("POST /feedback validates scores and enforces the daily tester limit", { timeout: 120000 }, async t => {
    const requests = []
    const tip = "Practise the final vowel slowly."
    const mock = createServer(async (req, res) => {
        let body = ""
        req.setEncoding("utf8")
        for await (const chunk of req) body += chunk
        requests.push({ path: req.url, body: JSON.parse(body) })
        res.writeHead(200, { "Content-Type": "application/json" })
        res.end(JSON.stringify({
            id: "resp_test", object: "response", status: "completed", created_at: 1700000000,
            output: [{
                id: "msg_test", type: "message", role: "assistant", status: "completed",
                content: [{ type: "output_text", text: tip, annotations: [] }],
            }],
        }))
    })
    mock.listen(0, "127.0.0.1")
    await once(mock, "listening")
    t.after(() => mock.close())
    const endpoint = `http://127.0.0.1:${mock.address().port}/v1`
    const { url, admin } = await startApi(t, { openAIEndpoint: endpoint })
    const owner = browser(url)
    assert.equal((await owner("/auth/login", admin)).status, 200)

    async function signInForFeedback(email) {
        const account = await signInTester(url, owner, email)
        return (word, language) => account("/feedback", { focusWord: word, language }, false)
    }

    const post = await signInForFeedback("first@example.invalid")
    const focusWord = {
        word: "three", accuracy: 64, errorType: "Mispronunciation",
        phonemes: [{ phoneme: "θ", accuracy: 42 }, { phoneme: "ɹ", accuracy: 88 }, { phoneme: "i", accuracy: 35 }],
    }

    const result = await post(focusWord)
    assert.equal(result.status, 200)
    assert.deepEqual(await result.json(), {
        word: "three", accuracy: 64, weakestPhoneme: focusWord.phonemes[2], feedback: tip,
    })
    assert.equal(requests[0].path, "/v1/responses")
    assert.match(requests[0].body.input[0].content[0].text, /three.*\/i\//)
    const noSounds = await post({ ...focusWord, phonemes: [] })
    assert.deepEqual(await noSounds.json(), { word: "three", accuracy: 64, weakestPhoneme: null, feedback: null })
    assert.equal(requests.length, 1)
    const zero = { phoneme: "θ", accuracy: 0 }
    assert.match(requests[0].body.instructions, /simple English/)
    assert.equal((await post(focusWord, "unsupported")).status, 400)
    const zeroScore = await post({ ...focusWord, phonemes: [zero] }, "ar")
    assert.match(requests[1].body.instructions, /Modern Standard Arabic/)
    assert.match(requests[1].body.input[0].content[0].text, /three.*\/θ\//)
    assert.deepEqual((await zeroScore.json()).weakestPhoneme, zero)
    assert.equal((await post(null)).status, 400)
    assert.equal((await post({ ...focusWord, word: " " })).status, 400)
    assert.equal((await post({ ...focusWord, accuracy: 6400 })).status, 400)
    assert.equal((await post({ ...focusWord, phonemes: [{ phoneme: "θ" }] })).status, 400)
    assert.equal((await post({ ...focusWord, accuracy: undefined })).status, 400)
    assert.equal(requests.length, 2)
    assert.equal((await browser(url)("/feedback", { focusWord }, false)).status, 401)

    // Twenty-eight more paid requests fit, despite validation failures and a no-sounds result.
    for (let count = 3; count <= 30; count++) {
        assert.equal((await post(focusWord)).status, 200, "Request " + count)
    }
    assert.equal((await post(focusWord)).status, 429)
    assert.equal((await post({ ...focusWord, phonemes: [] })).status, 200)
    assert.equal(requests.length, 30, "The rejected request must never reach OpenAI")

    const other = await signInForFeedback("second@example.invalid")
    const burst = await Promise.all(Array.from({ length: 35 }, () => other(focusWord)))
    assert.equal(burst.filter(r => r.status === 200).length, 30)
    assert.equal(burst.filter(r => r.status === 429).length, 5)
    assert.equal(requests.length, 60)

    for (let count = 1; count <= 31; count++)
        assert.equal((await owner("/feedback", { focusWord }, false)).status, 200)
    assert.equal(requests.length, 91, "Admins are exempt")
})

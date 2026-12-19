import assert from "node:assert/strict"
import { execFileSync, spawn } from "node:child_process"
import { once } from "node:events"
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs"
import { createServer } from "node:http"
import { join, resolve } from "node:path"
import { createInterface } from "node:readline"
import test from "node:test"

const api = resolve(import.meta.dirname, "../src/AccentSteps.Api")
const dll = join(api, "bin/Release/net10.0/AccentSteps.Api.dll")
const executable = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg"
const local = join(api, ".tools", executable)
const ffmpeg = process.env.FFmpeg__Path || (existsSync(local) ? local : executable)

// Override developer credentials and send any coaching requests to the local test server.
async function startApi(t, root, openAIEndpoint = "") {
    const server = spawn("dotnet", [
        dll, "--urls", "http://127.0.0.1:0", "--contentRoot", root,
        "--FFmpeg:Path", ffmpeg, "--AzureSpeech:Key=", "--AzureSpeech:Region=",
        `--OpenAI:Key=${openAIEndpoint ? "test-only" : ""}`, `--OpenAI:Endpoint=${openAIEndpoint}`,
    ], { cwd: root, windowsHide: true, stdio: ["ignore", "pipe", "inherit"] })
    const exited = once(server, "exit")
    t.after(async () => {
        server.kill()
        await exited
        rmSync(root, { recursive: true, maxRetries: 3 })
    })
    for await (const line of createInterface({ input: server.stdout })) {
        const match = line.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/)
        if (match) return match[1]
    }
    throw new Error("The API exited before listening")
}

test("POST /recordings saves the original, PCM WAV and passage without Azure", { timeout: 30000 }, async t => {
    const webm = execFileSync(ffmpeg, [
        "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=0.3",
        "-ac", "2", "-ar", "48000", "-c:a", "libopus", "-f", "webm", "pipe:1",
    ], { windowsHide: true })
    const root = mkdtempSync(join(api, "obj/recordings-test-"))
    const url = await startApi(t, root)
    const response = await fetch(url + "/antiforgery-token")
    assert.equal(response.status, 200, "Could not get an antiforgery token")
    const cookie = response.headers.get("set-cookie").split(";")[0]
    const { token } = await response.json()

    async function upload(bytes, passage, type = "audio/webm;codecs=opus") {
        const body = new FormData()
        body.append("audio", new Blob([bytes], { type }), "recording")
        body.append("passage", passage)
        return fetch(url + "/recordings", {
            method: "POST", headers: { cookie, RequestVerificationToken: token }, body,
        })
    }

    const passage = "We went for a walk."
    assert.equal((await upload(webm, " ")).status, 400)
    assert.equal((await upload(Buffer.alloc(0), passage)).status, 400)
    assert.equal((await upload(webm, passage, "text/plain")).status, 415)
    assert.equal((await upload("corrupted audio", passage)).status, 400)

    const result = await upload(webm, passage)
    assert.equal(result.status, 200)
    const { recordingId, bytes, message, assessment } = await result.json()
    assert.equal(bytes, webm.length)
    assert.equal(assessment, null)
    assert.match(message, /saved.*unavailable/i)

    const recordings = join(root, "Recordings")
    assert.deepEqual(readdirSync(recordings), [recordingId])
    const folder = join(recordings, recordingId)
    assert.deepEqual(readFileSync(join(folder, "audio.webm")), webm)
    assert.equal(readFileSync(join(folder, "passage.txt"), "utf8"), passage)
    const wav = readFileSync(join(folder, "audio.wav"))
    assert.equal(wav.toString("ascii", 0, 4), "RIFF")
    assert.equal(wav.toString("ascii", 8, 12), "WAVE")
    assert.equal(wav.readUInt16LE(20), 1) // PCM
    assert.equal(wav.readUInt16LE(22), 1) // mono
    assert.equal(wav.readUInt32LE(24), 16000)
    assert.equal(wav.readUInt16LE(34), 16)
    assert.ok(wav.length >= 0.3 * 16000 * 2)
})

test("POST /feedback identifies the weakest sound in a scored word", { timeout: 30000 }, async t => {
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
    const url = await startApi(t, mkdtempSync(join(api, "obj/feedback-test-")), endpoint)
    const post = focusWord => fetch(url + "/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ focusWord }),
    })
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
    const zeroScore = await post({ ...focusWord, phonemes: [zero] })
    assert.deepEqual((await zeroScore.json()).weakestPhoneme, zero)
    assert.equal((await post(null)).status, 400)
    assert.equal((await post({ ...focusWord, word: " " })).status, 400)
    assert.equal((await post({ ...focusWord, accuracy: 6400 })).status, 400)
    assert.equal((await post({ ...focusWord, phonemes: [{ phoneme: "θ" }] })).status, 400)
    assert.equal((await post({ ...focusWord, accuracy: undefined })).status, 400)
    assert.equal(requests.length, 2)
})

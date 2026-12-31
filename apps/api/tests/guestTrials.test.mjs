import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs"
import { join, resolve } from "node:path"
import test from "node:test"
import { passages } from "../../web/src/features/practice/passage.ts"
import { browser, createTestDatabase, launchServer, signInTester, startApi } from "./testApi.mjs"

const api = resolve(import.meta.dirname, "../src/AccentSteps.Api")
const executable = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg"
const local = join(api, ".tools", executable)
const ffmpeg = process.env.FFmpeg__Path || (existsSync(local) ? local : executable)
const count = 'SELECT count(*) FROM "GuestTrials"'

function testRoot(t) {
    const root = mkdtempSync(join(api, "obj/guest-trial-"))
    t.after(() => rmSync(root, { recursive: true, maxRetries: 3 }))
    return root
}

function tone(seconds) {
    return execFileSync(ffmpeg, [
        "-loglevel", "error", "-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`,
        "-ar", "48000", "-c:a", "libopus", "-b:a", "24k", "-f", "webm", "pipe:1",
    ], { windowsHide: true })
}

function audio(bytes) {
    const body = new FormData()
    body.append("audio", new Blob([bytes], { type: "audio/webm;codecs=opus" }), "recording")
    return body
}

async function usage(guest) {
    const response = await guest("/guest/usage")
    assert.equal(response.status, 200)
    assert.match(response.headers.get("cache-control"), /no-store/)
    return (await response.json()).status
}

test("guests get one validated check and only admins see aggregate usage", { timeout: 120000 }, async t => {
    const root = testRoot(t)
    const { url, admin, scalar, stop, launch } = await startApi(t, { root, ffmpeg })
    const cookies = new Map()
    const guest = browser(url, cookies)
    const owner = browser(url)
    const summary = "/admin/guest-trials"
    assert.equal((await owner("/auth/login", admin)).status, 200)
    const tester = await signInTester(url, owner, "guest-tests@example.invalid")
    assert.equal((await guest(summary)).status, 401)
    assert.equal((await tester(summary)).status, 403)
    const before = await owner(summary)
    assert.match(before.headers.get("cache-control"), /no-store/)
    assert.deepEqual(await before.json(), {
        windowDays: 30, attempts: 0, completed: 0, todayAttempts: 0, dailyLimit: 25, remaining: 25,
    })

    const clip = tone(20)
    const check = (bytes, csrf) => guest("/guest/check", audio(bytes), csrf)
    assert.equal((await check(clip)).status, 400, "no guest cookie")
    cookies.set("AccentSteps.Guest", "AccentSteps.Guest=invalid")
    assert.equal((await check(clip)).status, 400)
    const initial = await guest("/guest/usage")
    const cookie = initial.headers.getSetCookie().find(value => value.startsWith("AccentSteps.Guest="))
    assert.match(cookie, /;\s*httponly\b/i)
    assert.match(cookie, /;\s*samesite=strict\b/i)
    assert.equal(await usage(guest), "available")
    assert.equal((await guest("/recordings", audio(clip))).status, 401)
    assert.equal((await guest("/feedback", {})).status, 401)
    assert.equal((await check(clip, false)).status, 400)
    assert.equal((await check("invalid audio")).status, 400)
    assert.equal((await check(Buffer.alloc(2 * 1024 * 1024 + 1))).status, 413)
    assert.equal((await check(tone(21))).status, 422)
    assert.equal(scalar(count), "0")

    // Both requests share the same cookie. Missing Azure credentials simulate
    // a provider failure after reservation without any paid network activity.
    const responses = await Promise.all([check(clip), check(clip)])
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409])
    const result = await responses.find(r => r.ok).json()
    assert.equal(result.assessment, null)
    assert.ok(result.message)
    assert.equal(await usage(guest), "used")
    assert.equal(scalar(count), "1")
    assert.deepEqual(readdirSync(join(root, "Recordings")), [])
    for (const table of ["RecordingChecks", "DailyRecordingUsages", "DailyFeedbackUsages", "DailyPracticeActivities"])
        assert.equal(scalar(`SELECT count(*) FROM "${table}"`), "0")

    // Include a completed check yesterday and exclude one outside the 30-day window.
    scalar(`INSERT INTO "GuestTrials" ("GuestId", "CreatedAt", "Completed")
        VALUES (gen_random_uuid(), now() - interval '1 day', true),
               (gen_random_uuid(), now() - interval '31 days', true)`)
    assert.deepEqual(await (await owner(summary)).json(), {
        windowDays: 30, attempts: 2, completed: 1, todayAttempts: 1, dailyLimit: 25, remaining: 24,
    })
    // A new day refreshes the global budget, never the existing visitor's check.
    scalar(`UPDATE "GuestTrials" SET "CreatedAt" = now() - interval '1 day' WHERE NOT "Completed"`)
    await stop()
    const restarted = browser((await launch()).url, cookies)
    assert.equal(await usage(restarted), "used")
    assert.equal((await restarted("/guest/check", audio(clip))).status, 409)
})

test("guest budgets hold across instances, fresh cookies and concurrent checks", { timeout: 120000 }, async t => {
    const root = testRoot(t)
    const { env, scalar } = await createTestDatabase(t)
    const launch = limit => launchServer(t, root, {
        ...env, FFmpeg__Path: ffmpeg, GuestTrial__DailyLimit: String(limit),
    })
    const first = await launch(1)
    const second = await launch(1)
    const clip = tone(0.3)
    const submit = async guest => (await guest("/guest/check", audio(clip))).status
    const guests = [browser(first.url), browser(second.url)]
    for (const guest of guests) assert.equal(await usage(guest), "available")
    const results = await Promise.all(guests.map(submit))
    assert.deepEqual(results.sort(), [200, 429])
    assert.equal(scalar(count), "1")
    assert.equal(await usage(browser(first.url)), "daily")
    await Promise.all([first.stop(), second.stop()])

    // The rolling minute limit is shared by all browsers, even with ample daily capacity.
    const { url } = await launch(25)
    scalar(`UPDATE "GuestTrials" SET "CreatedAt" = now() - interval '1 day'`)
    for (let i = 0; i < 3; i++) {
        const guest = browser(url)
        assert.equal(await usage(guest), "available")
        assert.equal(await submit(guest), 200)
    }
    const waiting = browser(url)
    assert.equal(await usage(waiting), "busy")
    assert.equal(await submit(waiting), 429)
    assert.equal(scalar(count), "4")
    scalar(`UPDATE "GuestTrials" SET "CreatedAt" = now() - interval '61 seconds'`)
    assert.equal(await usage(waiting), "available")
    const disabled = browser((await launch(0)).url)
    assert.equal(await usage(disabled), "disabled")
    assert.equal(await submit(disabled), 503)
    assert.equal(scalar(count), "4")
})

test("the guest sample is reserved before speech and completion survives disconnect", { timeout: 120000 }, async t => {
    const { env, run } = await createTestDatabase(t)
    const probe = resolve(import.meta.dirname, "GuestAssessment.cs")
    run("dotnet", ["run", "-c", "Release", "-p:BuildProjectReferences=false", "--file", probe], {
        env: { ...env, CHECK_TEST_DATABASE: env.ConnectionStrings__DefaultConnection,
            GUEST_SAMPLE: passages.find(passage => passage.id === 1).text },
        timeout: 90000,
    })
})

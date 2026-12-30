import assert from "node:assert/strict"
import test from "node:test"
import { browser, signInTester, startApi } from "./testApi.mjs"

test("practice counts are private, atomic and independent of paid checks", { timeout: 120000 }, async t => {
    const { url, admin, scalar } = await startApi(t)
    const guest = browser(url)
    const owner = browser(url)
    const activity = "/practice-activity"
    const summary = "/admin/practice-activity"
    assert.equal((await owner("/auth/login", admin)).status, 200)
    const first = await signInTester(url, owner, "first@example.invalid")
    const second = await signInTester(url, owner, "second@example.invalid")

    assert.equal((await guest(activity, { action: "example" })).status, 401)
    assert.equal((await owner(activity, { action: "example" })).status, 403)
    assert.equal((await guest(summary)).status, 401)
    assert.equal((await first(summary)).status, 403)
    assert.equal((await first(activity, { action: "record" }, false)).status, 400)
    for (const body of [{ action: "unknown" }, { action: "record", audio: "data" },
        { action: "example", userId: "another" }, { action: "retake", passage: "text" }]) {
        assert.equal((await first(activity, body)).status, 400)
    }
    assert.equal((await first(activity, { action: "x".repeat(100) })).status, 413)
    assert.equal((await (await owner(summary)).json()).activeTesters, 0)
    const actions = ["record", "retake", "comparison", "example", "comparison", "retake"]
    const responses = await Promise.all(actions.map(action => first(activity, { action })))
    for (const response of responses) assert.equal(response.status, 204)
    assert.equal((await second(activity, { action: "example" })).status, 204)
    const rows = 'SELECT count(*) FROM "DailyPracticeActivities"'
    assert.equal(scalar(rows), "2")
    assert.equal(scalar('SELECT count(*) FROM "DailyRecordingUsages"'), "0")
    assert.equal(scalar('SELECT count(*) FROM "DailyFeedbackUsages"'), "0")
    const result = await owner(summary)
    assert.equal(result.status, 200)
    assert.match(result.headers.get("cache-control"), /no-store/)
    const expected = {
        windowDays: 30, activeTesters: 2, recordingStarts: 3, recordingTesters: 1,
        retakes: 2, retakingTesters: 1, comparisonPlays: 2, comparisonTesters: 1,
        examplePlays: 2, exampleTesters: 2, returningSessions: 0, returningTesters: 0,
    }
    assert.deepEqual(await result.json(), expected)

    // One tester also practised on two earlier days in the window and one expired day.
    scalar(`INSERT INTO "DailyPracticeActivities"
        ("UserId", "PracticeDate", "RecordingStarts", "Retakes", "ComparisonPlays", "ExamplePlays")
        SELECT "UserId", "PracticeDate" - age, 1, 0, 0, 0
        FROM "DailyPracticeActivities" CROSS JOIN unnest(ARRAY[1, 29, 30]) AS age
        WHERE "Retakes" > 0`)
    assert.equal(scalar(rows), "5")
    assert.deepEqual(await (await owner(summary)).json(), {
        ...expected, recordingStarts: 5, returningSessions: 2, returningTesters: 1,
    })
    assert.equal((await second(activity, { action: "example" })).status, 204)
    assert.equal(scalar(rows), "4")
    scalar(`DELETE FROM "AspNetUsers" WHERE "Email" = 'first@example.invalid'`)
    assert.equal(scalar(rows), "1")
    assert.equal((await (await owner(summary)).json()).returningTesters, 0)
})

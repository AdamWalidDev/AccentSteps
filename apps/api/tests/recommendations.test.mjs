import assert from "node:assert/strict"
import { once } from "node:events"
import { createServer } from "node:http"
import { resolve } from "node:path"
import test from "node:test"
import { passages } from "../../web/src/features/practice/passage.ts"
import { browser, createTestDatabase, signInTester, startApi } from "./testApi.mjs"

test("daily ranking, sound and word fallbacks, progress and local rollover", { timeout: 120000 }, async t => {
    const { env, run } = await createTestDatabase(t)
    run("dotnet", ["run", "-c", "Release", "-p:BuildProjectReferences=false",
        "--file", resolve(import.meta.dirname, "RecommendationChecks.cs")], {
        env: {
            ...env, CHECK_TEST_DATABASE: env.ConnectionStrings__DefaultConnection,
            TIMED_LESSONS: JSON.stringify(passages.map(p => ({
                Id: p.id, Title: p.title, Difficulty: p.difficulty,
                Words: p.exampleWords.map(([word, start, end]) => {
                    assert.ok(end > start)
                    return word
                }),
            }))),
        },
        timeout: 90000,
    })
})

test("only the signed-in learner can read and mark their stable daily set", { timeout: 120000 }, async t => {
    let coachingRequests = 0
    const coaching = createServer((request, response) => {
        coachingRequests++
        response.writeHead(400).end()
    })
    coaching.listen(0, "127.0.0.1")
    await once(coaching, "listening")
    t.after(() => coaching.close())
    const { url, admin, scalar } = await startApi(t, {
        openAIEndpoint: "http://127.0.0.1:" + coaching.address().port + "/v1",
    })
    const endpoint = "/recommendations/daily"
    const complete = endpoint + "/complete"
    const owner = browser(url)
    assert.equal((await owner(endpoint)).status, 401)
    assert.equal((await owner("/auth/login", admin)).status, 200)
    const learner = await signInTester(url, owner, "reader@example.invalid")
    const other = await signInTester(url, owner, "another@example.invalid")
    const id = scalar(`SELECT "Id" FROM "AspNetUsers" WHERE "Email" = 'reader@example.invalid'`)
    assert.equal((await learner(endpoint + "?utcOffsetMinutes=841")).status, 400)
    assert.equal((await learner(endpoint + "?difficulty=Invalid")).status, 400)
    assert.equal(scalar('SELECT count(*) FROM "DailyRecommendations"'), "0")
    scalar(`INSERT INTO "WordProgress" ("UserId","TargetLocale","WordId","ReviewStage","LastAssessedOn","NextReviewDate")
        SELECT '${id}', 'en-US', word, 0, CURRENT_DATE-4, CURRENT_DATE-3
        FROM (VALUES ('three'),('thirty')) AS w(word)`)
    scalar(`INSERT INTO "SoundProgress" ("UserId","TargetLocale","Phoneme","ReviewStage","LastMissedOn",
        "MissedDays","LastAssessedOn","NextReviewDate")
        VALUES ('${id}', 'en-US', 'θ', 0, CURRENT_DATE-4, 1, CURRENT_DATE-4, CURRENT_DATE-3)`)

    const now = new Date()
    const offset = now.getUTCHours() < 12 ? -720 : 840
    const path = endpoint + "?utcOffsetMinutes=" + offset
    const response = await learner(path + "&difficulty=Intermediate")
    assert.equal(response.status, 200)
    assert.match(response.headers.get("cache-control"), /private, no-store/)
    const plan = await response.json()
    assert.equal(plan.practiceDate, new Date(now.getTime() + offset * 60000).toISOString().slice(0, 10))
    assert.equal(plan.phoneme, "θ")
    assert.equal(plan.targetLocale, "en-US")
    assert.equal(plan.passage.id, 5)
    assert.deepEqual(plan.words.map(w => w.kind), ["review", "review", "new"])
    assert.equal(plan.words[2].wordId, "thursday")
    assert.ok(!("userId" in plan))
    for (const word of plan.words) {
        const passage = passages.find(p => p.id === word.passageId)
        const [text, start, end] = passage.exampleWords[word.exampleWordIndex]
        assert.equal(text, word.word)
        assert.ok(end > start)
    }
    const body = { practiceDate: plan.practiceDate, wordId: "three", utcOffsetMinutes: offset }
    assert.equal((await learner(complete, body, false)).status, 400)
    assert.equal((await learner(complete, { ...body, userId: id })).status, 400)
    assert.equal((await learner(complete, { ...body, practiceDate: "2020-01-01" })).status, 409)
    assert.equal((await learner(complete, { ...body, wordId: "rain" })).status, 404)
    assert.equal((await other(complete, body)).status, 404)
    assert.equal((await (await other(path)).json()).words.length, 0)
    const statuses = await Promise.all(["three", "thirty", "three"].map(async wordId =>
        (await learner(complete, { ...body, wordId })).status))
    assert.deepEqual(statuses, [204, 204, 204])
    plan.words[0].completed = plan.words[1].completed = true
    assert.deepEqual(await (await learner(path)).json(), plan)
    assert.equal(scalar('SELECT count(*) FROM "WordAssessments"'), "0")
    assert.equal(scalar('SELECT count(*) FROM "WordProgress" WHERE "ReviewStage" <> 0'), "0")
    assert.equal(coachingRequests, 0)
    assert.equal(scalar('SELECT count(*) FROM "RecordingChecks"'), "0")
    assert.equal(scalar('SELECT count(*) FROM "DailyRecordingUsages"'), "0")
    assert.equal(scalar('SELECT count(*) FROM "DailyFeedbackUsages"'), "0")
    scalar(`DELETE FROM "AspNetUsers" WHERE "Id" = '${id}'`)
    assert.equal(scalar('SELECT count(*) FROM "DailyRecommendations"'), "1")
})

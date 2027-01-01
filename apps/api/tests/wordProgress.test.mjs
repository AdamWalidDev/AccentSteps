import { resolve } from "node:path"
import test from "node:test"
import { passages } from "../../web/src/features/practice/passage.ts"
import { createTestDatabase } from "./testApi.mjs"

test("word reviews follow the learner's schedule and stay isolated by account and accent", { timeout: 120000 }, async t => {
    const { env, run } = await createTestDatabase(t)
    const probe = resolve(import.meta.dirname, "WordProgressChecks.cs")
    run("dotnet", ["run", "-c", "Release", "-p:BuildProjectReferences=false", "--file", probe], {
        env: { ...env, CHECK_TEST_DATABASE: env.ConnectionStrings__DefaultConnection },
        timeout: 90000,
    })
})

test("reliable catalog words update history and schedules once per take", { timeout: 120000 }, async t => {
    const { env, run } = await createTestDatabase(t)
    const probe = resolve(import.meta.dirname, "WordAssessmentChecks.cs")
    const words = new Set(passages.flatMap(passage => passage.exampleWords.map(([word]) => word.toLowerCase())))
    run("dotnet", ["run", "-c", "Release", "-p:BuildProjectReferences=false", "--file", probe], {
        env: { ...env, CHECK_TEST_DATABASE: env.ConnectionStrings__DefaultConnection, CATALOG_WORDS: [...words].join(" ") },
        timeout: 90000,
    })
})

test("sound reviews use the phonemes of assessed words and count distinct days", { timeout: 120000 }, async t => {
    const { env, run } = await createTestDatabase(t)
    const probe = resolve(import.meta.dirname, "SoundProgressChecks.cs")
    run("dotnet", ["run", "-c", "Release", "-p:BuildProjectReferences=false", "--file", probe], {
        env: { ...env, CHECK_TEST_DATABASE: env.ConnectionStrings__DefaultConnection },
        timeout: 90000,
    })
})

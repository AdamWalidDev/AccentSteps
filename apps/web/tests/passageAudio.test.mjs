import assert from "node:assert/strict"
import { statSync } from "node:fs"
import { test } from "node:test"
import { passages } from "../src/features/practice/passage.ts"

test("each passage has its own non-empty example audio file", () => {
    const examples = new Set()
    for (const { title, audio } of passages) {
        const file = new URL(`../public${audio}`, import.meta.url)
        const info = statSync(file)
        assert.ok(info.isFile() && info.size > 0, `Missing example for ${title}`)
        assert.ok(!examples.has(file.href), `Reused example for ${title}`)
        examples.add(file.href)
    }
})

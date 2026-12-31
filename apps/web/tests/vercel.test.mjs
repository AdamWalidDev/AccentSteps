import assert from "node:assert/strict"
import test from "node:test"

test("Vercel forwards only the API paths to the configured Render service", async t => {
    const original = process.env.RENDER_API_ORIGIN
    t.after(() => {
        if (original === undefined) delete process.env.RENDER_API_ORIGIN
        else process.env.RENDER_API_ORIGIN = original
    })
    delete process.env.RENDER_API_ORIGIN
    assert.deepEqual((await import("../vercel.mjs?demo")).config.rewrites, [])
    process.env.RENDER_API_ORIGIN = "https://example.onrender.com/"
    const { config } = await import("../vercel.mjs?api")
    const paths = ["/auth/:path*", "/admin/:path*", "/guest/:path*", "/antiforgery-token",
        "/recordings/:path*", "/practice-activity", "/feedback"]
    assert.deepEqual(config.rewrites, paths.map(source => ({ source, destination: "https://example.onrender.com" + source })))
    process.env.RENDER_API_ORIGIN = "https://example.onrender.com.invalid"
    await assert.rejects(import("../vercel.mjs?invalid"), /RENDER_API_ORIGIN/)
})

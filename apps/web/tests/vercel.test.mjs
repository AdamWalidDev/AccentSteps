import assert from "node:assert/strict"
import test from "node:test"

test("Vercel forwards only the API paths to the configured Render service", async t => {
    const original = process.env.RENDER_API_ORIGIN
    t.after(() => {
        if (original === undefined) delete process.env.RENDER_API_ORIGIN
        else process.env.RENDER_API_ORIGIN = original
    })
    delete process.env.RENDER_API_ORIGIN
    const trial = ["/try", "/try/"].map(source => ({ source, destination: "/index.html" }))
    assert.deepEqual((await import("../vercel.mjs?demo")).config.rewrites, trial)
    process.env.RENDER_API_ORIGIN = "https://example.onrender.com/"
    const { config } = await import("../vercel.mjs?api")
    const paths = ["/auth/:path*", "/admin/:path*", "/guest/:path*", "/antiforgery-token",
        "/recordings/:path*", "/recommendations/:path*", "/practice-activity", "/feedback"]
    assert.deepEqual(config.rewrites, [
        ...trial,
        ...paths.map(source => ({ source, destination: "https://example.onrender.com" + source })),
    ])
    process.env.RENDER_API_ORIGIN = "https://example.onrender.com.invalid"
    await assert.rejects(import("../vercel.mjs?invalid"), /RENDER_API_ORIGIN/)
})

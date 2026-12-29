import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { resolve } from "node:path"
import { createInterface } from "node:readline"
import test from "node:test"
import { createTestDatabase } from "./testApi.mjs"

const api = resolve(import.meta.dirname, "../src/AccentSteps.Api")

async function startRender(t, settings) {
    const env = { ...process.env }
    for (const key of Object.keys(env)) {
        if (/^(ASPNETCORE_|DOTNET_)?(TrustedProxies|ForwardedHeaders_Enabled|RENDER)(?:__|$)/i.test(key))
            delete env[key]
    }
    const server = spawn("dotnet", ["bin/Release/net10.0/AccentSteps.Api.dll", "--urls", "http://127.0.0.1:0"], {
        cwd: api, windowsHide: true, stdio: ["ignore", "pipe", "pipe"], timeout: 20000,
        env: {
            ...env, DOTNET_ENVIRONMENT: "Production", ASPNETCORE_ENVIRONMENT: "Production", RENDER: "true",
            DataProtection__CertificatePath: "", DataProtection__CertificateBase64: "", Beta__Initialize: "false",
            ConnectionStrings__DefaultConnection: "Host=127.0.0.1;Port=1;Database=unused",
            "Logging__LogLevel__Microsoft.Hosting.Lifetime": "Information", ...settings,
        },
    })
    const closed = once(server, "close")
    t.after(async () => { server.kill(); await closed })
    let errors = ""
    server.stderr.on("data", chunk => { errors += chunk })
    for await (const line of createInterface({ input: server.stdout })) {
        const match = line.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/)
        if (match) return match[1]
    }
    await closed
    throw new Error(errors || "API stopped before listening")
}

test("Render requires an explicit, valid proxy list before listening", async t => {
    await assert.rejects(startRender(t, {}), /TrustedProxies__0/)
    for (const invalid of ["bad", "0.0.0.0", "::", "127.1"]) {
        await assert.rejects(startRender(t, { TrustedProxies__0: "127.0.0.1", TrustedProxies__2: invalid }),
            /TrustedProxies__2/)
    }
    await assert.rejects(startRender(t, {
        TrustedProxies__0: "127.0.0.1", ASPNETCORE_FORWARDEDHEADERS_ENABLED: "true",
    }), /ASPNETCORE_FORWARDEDHEADERS_ENABLED/)
})

test("the beta refuses to initialize without a certificate or with conflicting sources", async t => {
    const beta = { TrustedProxies__0: "127.0.0.1", Beta__Initialize: "true" }
    await assert.rejects(startRender(t, beta), /Data Protection certificate is required/)
    await assert.rejects(startRender(t, {
        ...beta, DataProtection__CertificatePath: "test.pfx", DataProtection__CertificateBase64: "invalid",
    }), /only one Data Protection certificate source/)
    await assert.rejects(startRender(t, { ...beta, RENDER: "false" }), /requires the production Render service/)
})

test("a configured proxy can obtain a secure antiforgery cookie only for HTTPS", async t => {
    const { env } = await createTestDatabase(t)
    const url = await startRender(t, {
        TrustedProxies__0: "2001:db8::1", TrustedProxies__1: "127.0.0.1",
        ConnectionStrings__DefaultConnection: env.ConnectionStrings__DefaultConnection,
    })
    const endpoint = url + "/antiforgery-token"
    const token = await fetch(endpoint, { headers: { "X-Forwarded-Proto": "https" } })
    assert.equal(token.status, 200)
    assert.ok((await token.json()).token)
    assert.match(token.headers.get("set-cookie"), /;\s*secure\b/i)
    assert.equal((await fetch(endpoint)).status, 400)
    assert.equal((await fetch(endpoint, { headers: { "X-Forwarded-Proto": "https, http" } })).status, 400)
})

test("an unlisted peer cannot claim HTTPS even from loopback", async t => {
    const url = await startRender(t, { TrustedProxies__0: "192.0.2.1" })
    assert.equal((await fetch(url + "/health")).status, 200)
    const result = await fetch(url + "/antiforgery-token", { headers: { "X-Forwarded-Proto": "https" } })
    assert.equal(result.status, 400)
    assert.equal(result.headers.has("set-cookie"), false)
})

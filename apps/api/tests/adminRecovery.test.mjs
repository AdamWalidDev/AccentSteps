import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import test from "node:test"
import { browser, createTestDatabase, launchServer } from "./testApi.mjs"

const api = resolve(import.meta.dirname, "../src/AccentSteps.Api")
const dll = "bin/Release/net10.0/AccentSteps.Api.dll"

test("Render recovers only the named admin once, retaining the account", async t => {
    const { env, run, scalar } = await createTestDatabase(t)
    env.Beta__Initialize = "false"
    env.DataProtection__CertificateBase64 = ""
    const email = "admin@example.invalid"
    const original = "Aa1!" + randomUUID()
    const replacement = "Aa1!" + randomUUID()
    run("dotnet", [dll, "seed-roles"], { env })
    run("dotnet", [dll, "seed-admin"], { env, input: [email, original, ""].join("\n") })
    const request = run("dotnet", [dll, "prepare-admin-recovery"], {
        env, input: [email, replacement, replacement, ""].join("\n"),
    })
    assert.ok(!request.includes(replacement))
    const dir = mkdtempSync(join(tmpdir(), "accentsteps-"))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    const key = join(dir, "key.pem"), cert = join(dir, "cert.pem"), pfx = join(dir, "test.pfx")
    run("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=localhost",
        "-keyout", key, "-out", cert, "-days", "1"], { stdio: ["ignore", "pipe", "ignore"] })
    run("openssl", ["pkcs12", "-export", "-inkey", key, "-in", cert, "-out", pfx, "-passout", "pass:test"])
    const pg = Object.fromEntries(env.ConnectionStrings__DefaultConnection.split(";").map(s => s.split("=")))
    async function deploy(value, keep = false) {
        const server = await launchServer(t, api, {
            ...env, DOTNET_ENVIRONMENT: "Production", ASPNETCORE_ENVIRONMENT: "Production",
            RENDER: "true", TrustedProxies__0: "127.0.0.1", Beta__Initialize: "true",
            PGHOST: pg.Host, PGPORT: pg.Port, PGUSER: pg.Username, PGDATABASE: pg.Database, PGPASSWORD: pg.Password,
            DataProtection__CertificatePath: pfx, DataProtection__CertificatePassword: "test",
            AzureSpeech__Region: "unused", AzureSpeech__Key: "unused", OpenAI__Key: "unused",
            Beta__AdminEmail: email, Beta__AdminRecovery: value,
        })
        if (keep) return server
        await server.stop()
    }

    const stamp = () => scalar('SELECT "SecurityStamp" FROM "AspNetUsers"')
    const before = stamp()
    const id = scalar('SELECT "Id" FROM "AspNetUsers"')
    scalar(`UPDATE "AspNetUsers" SET "AccessFailedCount"=4, "LockoutEnd"=now()+interval '1 hour'`)
    await deploy("")
    await deploy(request.replace(/^\d+/, "1"))
    await deploy(request.replace(email, "wrong@example.invalid"))
    await deploy(request.slice(0, -4))
    assert.equal(stamp(), before)
    await deploy(request)
    assert.equal(scalar('SELECT "Id" FROM "AspNetUsers"'), id)
    assert.equal(scalar('SELECT "AccessFailedCount" FROM "AspNetUsers" WHERE "LockoutEnd" IS NULL'), "0")
    const after = stamp()
    assert.notEqual(after, before)
    scalar('UPDATE "AspNetUsers" SET "AccessFailedCount"=1')
    await deploy(request)
    assert.equal(stamp(), after)
    assert.equal(scalar('SELECT "AccessFailedCount" FROM "AspNetUsers"'), "1")

    const { url } = await deploy("", true)
    const client = browser(url, new Map(), { "X-Forwarded-Proto": "https" })
    assert.equal((await client("/auth/login", { email, password: original })).status, 401)
    assert.equal((await client("/auth/login", { email, password: replacement })).status, 200)
    assert.equal((await (await client("/auth/me")).json()).isAdmin, true)
})

import assert from "node:assert/strict"
import { execFileSync, spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { join, resolve } from "node:path"
import { createInterface } from "node:readline"
import test from "node:test"

const api = resolve(import.meta.dirname, "../src/AccentSteps.Api")
const dll = join(api, "bin/Release/net10.0/AccentSteps.Api.dll")

// Run against a fresh loopback-only database. Never reuse developer accounts.
async function startApi(t) {
    const run = (command, args, options = {}) =>
        execFileSync(command, args, { cwd: api, encoding: "utf8", windowsHide: true, ...options }).trim()
    const pgPassword = randomUUID()
    const id = run("docker", ["run", "--rm", "-d", "--pull=never", "-p", "127.0.0.1::5432",
        "-e", "POSTGRES_PASSWORD=" + pgPassword, "postgres:17-alpine"])
    assert.match(id, /^[0-9a-f]{64}$/)
    t.after(() => { run("docker", ["stop", "-t", "1", id]) })
    const port = run("docker", ["port", id, "5432/tcp"]).match(/^127\.0\.0\.1:(\d+)$/)[1]
    run("docker", ["exec", id, "sh", "-c",
        "until pg_isready -h 127.0.0.1 -U postgres >/dev/null; do sleep 0.2; done"], { timeout: 30000 })
    const env = {
        ...process.env, DOTNET_ENVIRONMENT: "Development", ASPNETCORE_ENVIRONMENT: "Development",
        ConnectionStrings__DefaultConnection:
            `Host=127.0.0.1;Port=${port};Database=invitations;Username=postgres;Password=${pgPassword}`,
        Logging__LogLevel__Default: "Warning", "Logging__LogLevel__Microsoft.Hosting.Lifetime": "Information",
        AzureSpeech__Key: "", OpenAI__Key: "",
    }
    run("dotnet", ["ef", "database", "update", "--no-build", "--configuration", "Release"], { env })
    run("dotnet", [dll, "seed-roles"], { env })
    const admin = { email: "admin@example.invalid", password: "Aa1!" + randomUUID() }
    run("dotnet", [dll, "seed-admin"], { env, input: admin.email + "\n" + admin.password + "\n" })

    const server = spawn("dotnet", [dll, "--urls", "http://127.0.0.1:0"], {
        cwd: api, env, windowsHide: true, stdio: ["ignore", "pipe", "inherit"],
    })
    const exited = once(server, "exit")
    t.after(async () => { server.kill(); await exited })
    const lines = createInterface({ input: server.stdout })
    for await (const line of lines) {
        const match = line.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/)
        if (match) return { url: match[1], admin }
    }
    throw new Error("The API exited before listening")
}

function browser(url) {
    const cookies = new Map()
    async function request(path, data, csrf = true) {
        const headers = {}
        if (data) {
            headers["Content-Type"] = "application/json"
            if (csrf) {
                const token = await request("/antiforgery-token")
                headers.RequestVerificationToken = (await token.json()).token
            }
        }
        headers.Cookie = [...cookies.values()].join("; ")
        const response = await fetch(url + path, {
            method: data ? "POST" : "GET", headers, body: JSON.stringify(data), redirect: "manual",
        })
        for (const cookie of response.headers.getSetCookie())
            cookies.set(cookie.split("=")[0], cookie.split(";")[0])
        return response
    }
    return request
}

test("only admins can invite, and only the latest unused link sets a tester password",
    { skip: process.env.RUN_INVITATION_TESTS !== "1", timeout: 120000 }, async t => {
        const { url, admin } = await startApi(t)
        const owner = browser(url)
        const visitor = browser(url)
        const create = "/admin/beta-testers"
        const preview = "/auth/invitations/preview"
        const accept = "/auth/invitations/accept"
        const email = "tester@example.invalid"
        const password = "Beta!2" + randomUUID()

        assert.equal((await visitor(create, { email })).status, 401)
        assert.equal((await visitor("/auth/register", { email, password })).status, 404)
        assert.equal((await owner("/auth/login", admin)).status, 200)
        assert.equal((await owner(create, { email }, false)).status, 400)
        assert.equal((await owner(create, { email: "bad" })).status, 400)
        assert.equal((await owner(create, { email, role: "Admin" })).status, 400)
        assert.equal((await owner(create, { email: admin.email, replace: true })).status, 409)
        const first = await owner(create, { email })
        assert.equal(first.status, 200)
        assert.match(first.headers.get("cache-control"), /no-store/)
        const original = await first.json()
        assert.equal((await visitor("/auth/login", { email, password })).status, 401)
        const duplicate = await owner(create, { email: email.toUpperCase() })
        assert.equal(duplicate.status, 409)
        assert.equal((await duplicate.json()).pending, true)
        assert.deepEqual(await (await visitor(preview, original)).json(), { email })
        const invite = await (await owner(create, { email, replace: true })).json()
        assert.equal((await visitor(accept, { invite: original, password })).status, 400)
        assert.equal((await visitor(preview, { ...invite, token: "invalid" })).status, 400)
        assert.equal((await visitor(accept, { invite, password }, false)).status, 400)
        assert.equal((await visitor(accept, { invite, password: "weak" })).status, 422)
        assert.equal((await visitor(accept, { invite, password })).status, 204)
        assert.equal((await visitor(preview, invite)).status, 400)
        assert.equal((await visitor(accept, { invite, password: password + "2" })).status, 400)
        assert.equal((await owner(create, { email, replace: true })).status, 409)
        assert.equal((await visitor("/auth/login", { email, password })).status, 200)
        assert.deepEqual(await (await visitor("/auth/me")).json(), { email, isAdmin: false, isBetaTester: true })
        assert.equal((await visitor(create, { email: "other@example.invalid" })).status, 403)
    })

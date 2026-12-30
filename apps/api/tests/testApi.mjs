import assert from "node:assert/strict"
import { execFileSync, spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { join, resolve } from "node:path"
import { createInterface } from "node:readline"

const api = resolve(import.meta.dirname, "../src/AccentSteps.Api")
const dll = join(api, "bin/Release/net10.0/AccentSteps.Api.dll")

// Run against a fresh loopback-only database. Never reuse developer accounts.
export async function createTestDatabase(t) {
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
            `Host=127.0.0.1;Port=${port};Database=accentsteps_test;Username=postgres;Password=${pgPassword}`,
        Logging__LogLevel__Default: "Warning", "Logging__LogLevel__Microsoft.Hosting.Lifetime": "Information",
        AzureSpeech__Key: "", AzureSpeech__Region: "", OpenAI__Key: "", OpenAI__Endpoint: "",
        RENDER: "false", DataProtection__CertificatePath: "",
    }
    run("dotnet", ["ef", "database", "update", "--no-build", "--configuration", "Release"], { env })
    const scalar = sql => run("docker", ["exec", id, "psql", "-U", "postgres", "-d", "accentsteps_test", "-Atc", sql])
    return { env, run, scalar }
}

export async function startApi(t, { root = api, ffmpeg, openAIEndpoint } = {}) {
    const { env, run, scalar } = await createTestDatabase(t)
    env.FFmpeg__Path = ffmpeg ?? ""
    if (openAIEndpoint) {
        env.OpenAI__Key = "test-only"
        env.OpenAI__Endpoint = openAIEndpoint
    }
    run("dotnet", [dll, "seed-roles"], { env })
    const admin = { email: "admin@example.invalid", password: "Aa1!" + randomUUID() }
    run("dotnet", [dll, "seed-admin"], { env, input: admin.email + "\n" + admin.password + "\n" })

    const launch = () => launchServer(t, root, env)
    return { ...await launch(), admin, launch, scalar }
}

export async function launchServer(t, root, env) {
    const server = spawn("dotnet", [dll, "--urls", "http://127.0.0.1:0", "--contentRoot", root], {
        cwd: api, env, windowsHide: true, stdio: ["ignore", "pipe", "inherit"],
    })
    const exited = once(server, "exit")
    const stop = async () => { if (!server.killed) server.kill(); await exited }
    t.after(stop)
    const lines = createInterface({ input: server.stdout })
    for await (const line of lines) {
        const match = line.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/)
        if (match) return { url: match[1], stop }
    }
    throw new Error("The API exited before listening")
}

export function browser(url, cookies = new Map(), defaults = {}) {
    async function request(path, data, csrf = true) {
        const headers = { ...defaults }
        if (data) {
            if (!(data instanceof FormData)) headers["Content-Type"] = "application/json"
            if (csrf) {
                const token = await request("/antiforgery-token")
                headers.RequestVerificationToken = (await token.json()).token
            }
        }
        headers.Cookie = [...cookies.values()].join("; ")
        const response = await fetch(url + path, {
            method: data ? "POST" : "GET", headers, redirect: "manual",
            body: data instanceof FormData ? data : JSON.stringify(data),
        })
        for (const cookie of response.headers.getSetCookie())
            cookies.set(cookie.split("=")[0], cookie.split(";")[0])
        return response
    }
    return request
}

export async function signInTester(url, owner, email, cookies) {
    const account = browser(url, cookies)
    const password = "Beta!2" + randomUUID()
    const invite = await (await owner("/admin/beta-testers", { email })).json()
    assert.equal((await account("/auth/invitations/accept", { invite, password })).status, 204)
    assert.equal((await account("/auth/login", { email, password })).status, 200)
    return account
}

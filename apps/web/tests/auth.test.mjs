import assert from "node:assert/strict"
import { test } from "node:test"
import { getCurrentUser, login, logout } from "../src/features/auth/auth.ts"

test("only a signed-out session returns null", async t => {
    const request = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 401 }))
    assert.equal(await getCurrentUser(), null)

    request.mock.mockImplementation(async () => new Response(null, { status: 503 }))
    await assert.rejects(getCurrentUser(), /session/)
    request.mock.mockImplementation(async () => Response.json({}))
    await assert.rejects(getCurrentUser(), /session/)
})

test("login checks the session and logout gets a fresh antiforgery token", async t => {
    const user = { email: "tester@example.invalid", isAdmin: false, isBetaTester: true }
    let tokens = 0
    const request = t.mock.method(globalThis, "fetch", async (url, options) => {
        if (url === "/antiforgery-token") return Response.json({ token: `token-${++tokens}` })
        if (url === "/auth/me") return Response.json(user)

        assert.equal(options.method, "POST")
        if (url === "/auth/login") {
            assert.equal(options.headers.RequestVerificationToken, "token-1")
            assert.equal(options.headers["Content-Type"], "application/json")
            assert.deepEqual(JSON.parse(options.body), { email: user.email, password: " test password " })
        } else {
            assert.equal(url, "/auth/logout")
            assert.equal(options.headers.RequestVerificationToken, "token-2")
        }
        return Response.json({ message: "OK" })
    })

    assert.deepEqual(await login(`  ${user.email}  `, " test password "), user)
    await logout()
    assert.deepEqual(request.mock.calls.map(call => call.arguments[0]), [
        "/antiforgery-token", "/auth/login", "/auth/me", "/antiforgery-token", "/auth/logout",
    ])
})

test("missing antiforgery tokens prevent either form from being submitted", async t => {
    const request = t.mock.method(globalThis, "fetch", async () => Response.json({ token: null }))
    await assert.rejects(login("tester@example.invalid", "example"), /token/)
    await assert.rejects(logout(), /token/)
    assert.deepEqual(request.mock.calls.map(call => call.arguments[0]), ["/antiforgery-token", "/antiforgery-token"])
})

test("login distinguishes invalid credentials from a session that did not start", async t => {
    let accepted = false
    t.mock.method(globalThis, "fetch", async url => {
        if (url === "/antiforgery-token") return Response.json({ token: "test-token" })
        if (url === "/auth/login" && accepted) return Response.json({ message: "Login successful." })
        return new Response(null, { status: 401 })
    })
    await assert.rejects(login("tester@example.invalid", "example"), /email and password/)
    accepted = true
    await assert.rejects(login("tester@example.invalid", "example"), /confirm your session/)
})

test("logout accepts an expired session and reports server failures", async t => {
    let status = 401
    t.mock.method(globalThis, "fetch", async url =>
        url === "/antiforgery-token" ? Response.json({ token: "test-token" }) : new Response(null, { status }))
    await logout()
    status = 503
    await assert.rejects(logout(), /sign out/)
})

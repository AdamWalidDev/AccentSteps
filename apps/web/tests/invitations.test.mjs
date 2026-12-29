import assert from "node:assert/strict"
import test from "node:test"
import {
    acceptInvitation, createPrivateInvite, invitationLink, inviteBetaTester, previewInvitation,
    privateInvitationMessage, readInvitation,
} from "../src/features/auth/invitations.ts"

const invite = { userId: "test-id", token: "test+token/with=encoding&" }

test("invitation links keep credentials in the fragment and survive encoding", () => {
    const link = new URL(invitationLink("https://example.invalid", invite))
    assert.equal(link.pathname + link.search, "/")
    assert.deepEqual(readInvitation(link.hash), invite)
    assert.equal(readInvitation("#lessons"), null)
    assert.equal(readInvitation(""), null)
})

test("a private invitation keeps the secret in the fragment and accepts the tester’s chosen email", async t => {
    const signup = { userId: null, token: "private+token/with=encoding&" }
    const calls = []
    t.mock.method(globalThis, "fetch", async (url, options) => {
        if (url === "/antiforgery-token") return Response.json({ token: "csrf" })
        assert.equal(options.headers.RequestVerificationToken, "csrf")
        calls.push([url, JSON.parse(options.body)])
        if (url === "/admin/beta-links") return Response.json(signup)
        if (url === "/auth/invitations/preview") return Response.json({ chooseEmail: true })
        return new Response(null, { status: 204 })
    })
    const link = new URL(invitationLink("https://example.invalid", await createPrivateInvite()))
    assert.equal(link.pathname + link.search, "/")
    assert.deepEqual(readInvitation(link.hash), signup)
    assert.equal(privateInvitationMessage(link.href).split(link.href).length, 2)
    assert.equal(await previewInvitation(signup, new AbortController().signal), null)
    await acceptInvitation(signup, "BetaPassword!1", " chosen@example.invalid ")
    assert.deepEqual(calls, [
        ["/admin/beta-links", {}],
        ["/auth/invitations/preview", signup],
        ["/auth/invitations/accept", { invite: signup, password: "BetaPassword!1", email: "chosen@example.invalid" }],
    ])
})

test("creating and accepting an invite uses a new antiforgery token for each POST", async t => {
    const email = "test@example.invalid"
    const password = " Test!23 "
    const controller = new AbortController()
    let tokens = 0
    const requests = []
    t.mock.method(globalThis, "fetch", async (url, options) => {
        if (url === "/antiforgery-token") return Response.json({ token: "csrf-" + ++tokens })
        assert.equal(options.method, "POST")
        assert.equal(options.headers.RequestVerificationToken, "csrf-" + (requests.length + 1))
        requests.push([url, JSON.parse(options.body)])
        if (url === "/admin/beta-testers") return Response.json(invite)
        if (url === "/auth/invitations/preview") return Response.json({ email })
        return new Response(null, { status: 204 })
    })
    assert.deepEqual(await inviteBetaTester(" " + email + " ", false), invite)
    assert.equal(await previewInvitation(invite, controller.signal), email)
    await acceptInvitation(invite, password, "cannot-change@example.invalid")
    assert.deepEqual(requests, [
        ["/admin/beta-testers", { email, replace: false }],
        ["/auth/invitations/preview", invite],
        ["/auth/invitations/accept", { invite, password }],
    ])
})

test("a pending invitation requires explicit replacement and an existing account stays protected", async t => {
    const email = "test@example.invalid"
    let existing = false
    t.mock.method(globalThis, "fetch", async (url, options) => {
        if (url === "/antiforgery-token") return Response.json({ token: "csrf" })
        if (existing) return new Response(null, { status: 409 })
        if (JSON.parse(options.body).replace) return Response.json(invite)
        return Response.json({ pending: true }, { status: 409 })
    })
    assert.equal(await inviteBetaTester(email, false), null)
    assert.deepEqual(await inviteBetaTester(email, true), invite)
    existing = true
    await assert.rejects(inviteBetaTester(email, true), /already exists/)
})

test("invalid links, password rules and lost admin access show helpful errors", async t => {
    const signal = new AbortController().signal
    t.mock.method(globalThis, "fetch", async url => {
        if (url === "/antiforgery-token") return Response.json({ token: "csrf" })
        if (url === "/admin/beta-testers") return new Response(null, { status: 403 })
        if (url === "/auth/invitations/preview") return new Response(null, { status: 400 })
        return Response.json({ errors: ["Choose a stronger password."] }, { status: 422 })
    })
    await assert.rejects(previewInvitation(invite, signal), /expired/)
    await assert.rejects(acceptInvitation(invite, "weak"), /stronger password/)
    await assert.rejects(inviteBetaTester("test@example.invalid", false), /admin/)
})

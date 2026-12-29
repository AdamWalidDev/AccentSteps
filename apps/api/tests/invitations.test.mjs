import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { browser, startApi } from "./testApi.mjs"

test("only admins can invite, and only the latest unused link sets a tester password",
    { skip: process.env.RUN_INVITATION_TESTS !== "1", timeout: 120000 }, async t => {
        const { url, admin, stop, launch, scalar } = await startApi(t)
        const cookies = new Map()
        let owner = browser(url, cookies)
        let visitor = browser(url)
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
        assert.ok(Number(scalar('SELECT count(*) FROM "DataProtectionKeys"')) > 0)
        await stop()
        const restarted = await launch()
        owner = browser(restarted.url, cookies)
        visitor = browser(restarted.url)
        assert.equal((await owner("/auth/me")).status, 200, "admin session survives a process restart")
        assert.equal((await visitor(preview, invite)).status, 200, "pending invite survives a process restart")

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

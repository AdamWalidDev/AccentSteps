import { getToken } from "./auth.ts"

export type Invitation = { userId: string | null; token: string }

export class InvitationError extends Error {}

const invalidLink = "This link is invalid, expired or already used. Ask your admin for a new invitation."

async function post(path: string, data: unknown, signal?: AbortSignal) {
    return fetch(path, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            RequestVerificationToken: await getToken(signal),
        },
        body: JSON.stringify(data),
        signal,
    })
}

export async function inviteBetaTester(email: string, replace: boolean) {
    const response = await post("/admin/beta-testers", { email: email.trim(), replace })
    if (response.status === 401 || response.status === 403)
        throw new InvitationError("Sign in as an admin to create invitations.")
    if (response.status === 409) {
        const conflict = await response.json().catch(() => null)
        if (conflict?.pending === true) return null
        throw new InvitationError("This account already exists or has changed. Check the email address.")
    }
    if (response.status === 400) throw new InvitationError("Check the email address and try again.")
    if (!response.ok) throw new Error()

    const invite: Invitation = await response.json()
    if (!invite?.userId || !invite.token) throw new Error()
    return invite
}

export async function createPrivateInvite() {
    const response = await post("/admin/beta-links", {})
    if (response.status === 401 || response.status === 403)
        throw new InvitationError("Sign in as an admin to create invitations.")
    if (!response.ok) throw new Error()

    const invite: Invitation = await response.json()
    if (invite?.userId !== null || !invite.token) throw new Error()
    return invite
}

export function privateInvitationMessage(link: string) {
    return [
        "Thanks for offering to try AccentSteps! Here’s your private link to choose an email and password.",
        link,
        "It works once and expires in 24 hours. Please keep it private.",
        "Try “A rainy day” and record a second take. What helped you decide what to change? Was anything confusing?",
        "Stop keeps your take in your browser. “Check pronunciation” sends your audio and the passage to Azure Speech. If the service fails, “Retry check” resends your take once. “Get result” sends no audio. OpenAI gets a word and its target sound for tips.",
        "Daily counts on your beta account cover recording starts and completions, local and guided retakes, checks, example plays and comparisons offered and played. These counts contain no audio.",
    ].join("\n\n")
}

// Keep the invitation out of HTTP request URLs and referrers.
export function invitationLink(origin: string, invite: Invitation) {
    const url = new URL("/", origin)
    url.hash = invite.userId === null
        ? new URLSearchParams({ signup: invite.token }).toString()
        : new URLSearchParams({ invite: invite.userId, token: invite.token }).toString()
    return url.href
}

export function readInvitation(hash: string): Invitation | null {
    const params = new URLSearchParams(hash.slice(1))
    if (params.has("signup")) return { userId: null, token: params.get("signup") ?? "" }
    if (!params.has("invite")) return null
    return { userId: params.get("invite") ?? "", token: params.get("token") ?? "" }
}

export async function previewInvitation(invite: Invitation, signal: AbortSignal): Promise<string | null> {
    if (invite.userId === "" || !invite.token) throw new InvitationError(invalidLink)
    const response = await post("/auth/invitations/preview", invite, signal)
    if (response.status === 400) throw new InvitationError(invalidLink)
    if (!response.ok) throw new Error()
    const { email, chooseEmail } = await response.json()
    if (invite.userId === null && chooseEmail === true) return null
    if (invite.userId === null || !email) throw new Error()
    return email
}

export async function acceptInvitation(invite: Invitation, password: string, email?: string) {
    const response = await post("/auth/invitations/accept", {
        invite, password, email: invite.userId === null ? email?.trim() : undefined,
    })
    if (response.status === 400) throw new InvitationError(invalidLink)
    if (response.status === 422) {
        const { errors } = await response.json()
        throw new InvitationError(errors.join(" "))
    }
    if (response.status !== 204) throw new Error()
}

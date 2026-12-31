import { useEffect, useState } from "react"
import { getToken } from "../auth/auth"
import { prefetchToken } from "./recording"
import type { WordScore } from "./PassageRecorder"

export const guestSeconds = 20
export const guestBytes = 2 * 1024 * 1024

const messages = {
    loading: "Checking availability… You can record while you wait.",
    available: "One free pronunciation check. No sign-up needed.",
    used: "You’ve used your free check. Keep practising locally or sign in with a beta account.",
    daily: "Today’s free checks are all taken. Try again after midnight UTC or practise locally.",
    busy: "Free checks are busy. Try again in a minute. You can still practise locally.",
    disabled: "Free checks are paused. You can still practise locally.",
    session: "We couldn’t verify this session. Allow cookies, then check availability. Your recording is still here.",
    offline: "Couldn’t load your free check. You can still practise locally.",
}

type Status = keyof typeof messages

export function useGuestTrial(enabled: boolean) {
    const [status, setStatus] = useState<Status>("loading")
    const [token, setToken] = useState<ReturnType<typeof prefetchToken>>()
    const [attempt, setAttempt] = useState(0)
    useEffect(() => {
        if (!enabled) return
        const controller = new AbortController()
        const { signal } = controller
        async function load() {
            try {
                const response = await fetch("/guest/usage", { signal, cache: "no-store" })
                if (!response.ok) throw new Error()
                const data = await response.json()
                if (signal.aborted) return
                // Prepare once per guest session, even if the microphone is already running.
                if (data.status === "available") setToken(prefetchToken(signal))
                setStatus(Object.hasOwn(messages, data.status) ? data.status : "offline")
            } catch {
                if (!signal.aborted) setStatus("offline")
            }
        }
        void load()
        return () => controller.abort()
    }, [enabled, attempt])

    function refresh() {
        setToken(undefined)
        setStatus("loading")
        setAttempt(n => n + 1)
    }
    return { status, message: messages[status], refresh, setStatus, token }
}

type GuestResult = {
    message: string
    assessment: { words: WordScore[] } | null
    status: Status
}

// Never retry an ambiguous upload or route a guest to the account recovery API.
export async function checkSample(audio: Blob, signal: AbortSignal, prepared?: Promise<string | undefined>): Promise<GuestResult> {
    const body = new FormData()
    body.append("audio", audio, "recording")
    const token = await prepared ?? await getToken(signal)
    const response = await fetch("/guest/check", {
        method: "POST", headers: { RequestVerificationToken: token }, body, signal,
    })
    if (response.ok) {
        const { message, assessment } = await response.json()
        return { status: "used", message, assessment }
    }
    if (response.status === 409) return { status: "used", message: messages.used, assessment: null }
    if (response.status === 429) {
        const data = await response.json().catch(() => null)
        const status = data?.status === "daily" ? "daily" : "busy"
        return { status, message: messages[status], assessment: null }
    }
    // Cookie and antiforgery failures have no JSON audio validation message.
    // Let the visitor renew the session without discarding or resending the take.
    if (response.status === 400 && typeof await response.json().catch(() => null) !== "string") {
        return { status: "session", message: messages.session, assessment: null }
    }
    if ([400, 413, 415, 422].includes(response.status)) {
        const message = response.status === 400
            ? "No check used. We couldn’t read the audio. Please record another take."
            : "No check used. Record a shorter take, up to 20 seconds and 2 MiB."
        return { status: "available", message, assessment: null }
    }
    throw new Error("Unconfirmed guest check")
}

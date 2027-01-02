import { useEffect, useState } from "react"
import { getToken } from "../auth/auth"
import { prefetchToken } from "./recording"
import { labels, type RecorderMessage } from "./recorderMessage"
import type { WordScore } from "./PassageRecorder"

export const guestSeconds = 20
export const guestBytes = 2 * 1024 * 1024

const messages = {
    loading: labels("Checking availability… You can record while you wait.",
        "نتحقّق من توفّر التقييم… يمكنك التسجيل أثناء الانتظار."),
    available: labels("One free pronunciation check. No sign-up needed.",
        "تقييم واحد مجاني لنطقك، من دون تسجيل حساب."),
    used: labels("You’ve used your free check. Keep practising locally or sign in with a beta account.",
        "استخدمت تقييمك المجاني. يمكنك متابعة التدريب على جهازك أو تسجيل الدخول بحساب تجريبي."),
    daily: labels("Today’s free checks are all taken. Try again after midnight UTC or practise locally.",
        "نفدت التقييمات المجانية لهذا اليوم. عُد بعد منتصف الليل بالتوقيت العالمي المنسّق أو تدرّب على جهازك."),
    busy: labels("Free checks are busy. Try again in a minute. You can still practise locally.",
        "خدمة التقييم المجاني مشغولة. حاول بعد دقيقة. يمكنك متابعة التدريب على جهازك."),
    disabled: labels("Free checks are paused. You can still practise locally.",
        "التقييمات المجانية متوقّفة مؤقتًا. يمكنك متابعة التدريب على جهازك."),
    session: labels("We couldn’t verify this session. Allow cookies, then check availability. Your recording is still here.",
        "تعذّر التحقّق من الجلسة. اسمح بملفات تعريف الارتباط ثم تحقّق من توفّر التقييم. ما زال تسجيلك هنا."),
    offline: labels("Couldn’t load your free check. You can still practise locally.",
        "تعذّر تحميل تقييمك المجاني. يمكنك متابعة التدريب على جهازك."),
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

type GuestResult = RecorderMessage & {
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
    if (response.status === 409) return { status: "used", ...messages.used, assessment: null }
    if (response.status === 429) {
        const data = await response.json().catch(() => null)
        const status = data?.status === "daily" ? "daily" : "busy"
        return { status, ...messages[status], assessment: null }
    }
    // Cookie and antiforgery failures have no JSON audio validation message.
    // Let the visitor renew the session without discarding or resending the take.
    if (response.status === 400 && typeof await response.json().catch(() => null) !== "string") {
        return { status: "session", ...messages.session, assessment: null }
    }
    if ([400, 413, 415, 422].includes(response.status)) {
        const notice = response.status === 400
            ? labels("No check used. We couldn’t read the audio. Please record another take.",
                "لم يُخصم أي تقييم. تعذّرت قراءة التسجيل. سجّل من جديد.")
            : labels("No check used. Record a shorter take, up to 20 seconds and 2 MiB.",
                "لم يُخصم أي تقييم. سجّل مقطعًا أقصر لا يتجاوز 20 ثانية و2 ميبيبايت.")
        return { status: "available", ...notice, assessment: null }
    }
    throw new Error("Unconfirmed guest check")
}

import type { WordScore } from "./PassageRecorder"

export const maxRecordingSeconds = 60
export const maxUploadBytes = 5 * 1024 * 1024

export function startRecording(recorder: MediaRecorder, onComplete: (audio: Blob | null, timedOut: boolean) => void,
    maxSeconds = maxRecordingSeconds) {
    const chunks: Blob[] = []
    let reason: "stop" | "timeout" | undefined
    let discarded = false

    function releaseMicrophone() {
        recorder.stream.getTracks().forEach(track => track.stop())
    }

    recorder.addEventListener("dataavailable", event => {
        if (!discarded && event.data.size > 0) chunks.push(event.data)
    })
    recorder.addEventListener("error", () => { reason = undefined })
    // The final dataavailable event arrives after stop() and before the stop event.
    recorder.addEventListener("stop", () => {
        clearTimeout(timer)
        if (discarded) return
        releaseMicrophone()
        const audio = reason && chunks.length ? new Blob(chunks, { type: chunks[0].type || recorder.mimeType }) : null
        onComplete(audio, reason === "timeout")
    }, { once: true })

    function finish(cause: "stop" | "timeout") {
        if (recorder.state === "inactive" || discarded || reason) return
        clearTimeout(timer)
        reason = cause
        recorder.stop()
    }

    recorder.start()
    const timer = setTimeout(() => finish("timeout"), maxSeconds * 1000)
    return {
        stop() { finish("stop") },
        discard() {
            clearTimeout(timer)
            discarded = true
            releaseMicrophone()
        },
    }
}

export type CheckAction = "check" | "recover" | "retry"

type AssessmentResult = {
    message: string
    assessment: { words: WordScore[] } | null
    canRetry?: boolean
    exhausted?: boolean
    accepted?: boolean
    next?: CheckAction
}

async function fetchToken(signal: AbortSignal): Promise<string> {
    const tokenResponse = await fetch("/antiforgery-token", { signal })
    if (!tokenResponse.ok) throw new Error("Could not get upload token")
    const { token } = await tokenResponse.json()
    if (!token) throw new Error("Missing upload token")

    return token
}

// A failed warm-up must not interrupt recording. Retry once on submission.
export function prefetchToken(signal: AbortSignal) {
    return fetchToken(signal).catch(() => undefined)
}

type CheckRequest = {
    takeId: string
    action: CheckAction
    token?: Promise<string | undefined>
}

const tooLarge = {
    message: "No check used. This recording is over 5 MiB. You can replay it or record a shorter take.",
    assessment: null, canRetry: false,
}

function interrupted(): AssessmentResult {
    return {
        message: "We couldn’t confirm your check. Select “Get result” to see if it went through.",
        assessment: null, next: "recover",
    }
}

// Read-only recovery is available even when the last check was used. Never resend audio on a network error.
export async function requestAssessment(
    audio: Blob, passage: string, signal: AbortSignal, check: CheckRequest,
): Promise<AssessmentResult> {
    signal.throwIfAborted()
    if (check.action === "recover") {
        try {
            const response = await fetch(`/recordings/${check.takeId}`, { signal, cache: "no-store" })
            if (response.status === 404) {
                return {
                    message: "We couldn’t find this check. You can submit the same take again.",
                    assessment: null, next: "check",
                }
            }
            return await readResult(response)
        } catch {
            signal.throwIfAborted()
            return interrupted()
        }
    }

    if (audio.size > maxUploadBytes) return tooLarge
    const prepared = await check.token
    signal.throwIfAborted()
    const token = prepared ?? await fetchToken(signal)
    signal.throwIfAborted()
    const body = new FormData()
    body.append("audio", audio, "recording")
    body.append("passage", passage)
    body.append("takeId", check.takeId)
    body.append("utcOffsetMinutes", String(-new Date().getTimezoneOffset()))
    if (check.action === "retry") body.append("retry", "true")
    try {
        const response = await fetch("/recordings", {
            method: "POST",
            headers: { RequestVerificationToken: token },
            body,
            signal,
        })
        return await readResult(response)
    } catch {
        signal.throwIfAborted()
        return interrupted()
    }
}

async function readResult(response: Response): Promise<AssessmentResult> {
    if (response.status === 401 || response.status === 403) {
        return {
            message: "We couldn’t verify your account. You can still play your take or record again.",
            assessment: null,
        }
    }
    if (response.status === 202) {
        return {
            message: "Your check is still running. Get the result in a moment.",
            assessment: null, accepted: true, next: "recover",
        }
    }
    if (response.status === 410) {
        return {
            message: "Your check went through, but the result is no longer available. You can still play your take.",
            assessment: null, accepted: true,
        }
    }
    if (response.status === 409) {
        return { message: "This take doesn’t match the original check. No extra check used.", assessment: null }
    }

    if (response.status === 413) return tooLarge
    if (response.status === 422) {
        return {
            message: `No check used. This take is too long. Record again and stop within ${maxRecordingSeconds} seconds.`,
            assessment: null, canRetry: false,
        }
    }
    if (response.status === 400 || response.status === 415) {
        return { message: "No new check used. We couldn’t read the audio. Please record another take.", assessment: null }
    }
    if (response.status === 429) {
        return {
            message: "You’ve used all 10 pronunciation checks for today. You can still listen to your recording. Checks reset at midnight UTC.",
            assessment: null,
            canRetry: false,
            exhausted: true,
        }
    }
    if (!response.ok) return interrupted()
    // A check was accepted even if the provider found no speech or returned no score.
    const result = await response.json()
    if (result.canRetry) return { ...result, accepted: true, next: "retry" }
    return { ...result, accepted: true }
}

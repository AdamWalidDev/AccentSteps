import type { WordScore } from "./PassageRecorder"

export const maxRecordingSeconds = 60
export const maxUploadBytes = 5 * 1024 * 1024

export function startRecording(recorder: MediaRecorder, onComplete: (audio: Blob | null, timedOut: boolean) => void) {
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
    const timer = setTimeout(() => finish("timeout"), maxRecordingSeconds * 1000)
    return {
        stop() { finish("stop") },
        discard() {
            clearTimeout(timer)
            discarded = true
            releaseMicrophone()
        },
    }
}

type AssessmentResult = {
    message: string
    assessment: { words: WordScore[] } | null
    canRetry?: boolean
    exhausted?: boolean
    accepted?: boolean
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

export async function requestAssessment(
    audio: Blob, passage: string, signal: AbortSignal, pendingToken?: Promise<string | undefined>,
): Promise<AssessmentResult> {
    const tooLarge = {
        message: "This recording is over 5 MiB. You can replay it or record a shorter take.",
        assessment: null, canRetry: false,
    }
    if (audio.size > maxUploadBytes) return tooLarge

    const prepared = await pendingToken
    signal.throwIfAborted()
    const token = prepared ?? await fetchToken(signal)
    signal.throwIfAborted()
    const body = new FormData()
    body.append("audio", audio, "recording")
    body.append("passage", passage)
    const response = await fetch("/recordings", {
        method: "POST",
        headers: { RequestVerificationToken: token },
        body,
        signal,
    })

    if (response.status === 413) return tooLarge
    if (response.status === 422) {
        return {
            message: `This take is too long. Record again and stop within ${maxRecordingSeconds} seconds.`,
            assessment: null, canRetry: false,
        }
    }
    if (response.status === 400 || response.status === 415) {
        return { message: "We couldn’t read the audio. Please record another take.", assessment: null }
    }
    if (response.status === 429) {
        return {
            message: "You’ve used all 10 pronunciation checks for today. You can still listen to your recording. Checks reset at midnight UTC.",
            assessment: null,
            canRetry: false,
            exhausted: true,
        }
    }
    if (!response.ok) throw new Error(`Assessment failed (HTTP ${response.status})`)
    // A check was accepted even if the provider found no speech or returned no score.
    return { ...await response.json(), accepted: true }
}

import type { WordScore } from "./PassageRecorder"

export function startRecording(recorder: MediaRecorder, onComplete: (audio: Blob | null) => void) {
    const chunks: Blob[] = []
    let stoppedByLearner = false
    let discarded = false

    function releaseMicrophone() {
        recorder.stream.getTracks().forEach(track => track.stop())
    }

    recorder.addEventListener("dataavailable", event => {
        if (!discarded && event.data.size > 0) chunks.push(event.data)
    })
    recorder.addEventListener("error", () => { stoppedByLearner = false })
    // The final dataavailable event arrives after stop() and before the stop event.
    recorder.addEventListener("stop", () => {
        if (discarded) return
        releaseMicrophone()
        if (!stoppedByLearner || !chunks.length) {
            onComplete(null)
            return
        }
        onComplete(new Blob(chunks, { type: chunks[0].type || recorder.mimeType }))
    }, { once: true })

    recorder.start()
    return {
        stop() {
            if (recorder.state === "inactive" || discarded) return
            stoppedByLearner = true
            recorder.stop()
        },
        discard() {
            discarded = true
            releaseMicrophone()
        },
    }
}

type AssessmentResult = {
    message: string
    assessment: { words: WordScore[] } | null
    canRetry?: boolean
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

    if (response.status === 400 || response.status === 415) {
        return { message: "We couldn’t read the audio. Please record another take.", assessment: null }
    }
    if (response.status === 429) {
        return {
            message: "You’ve used all 10 pronunciation checks for today. You can still listen to your recording. Checks reset at midnight UTC.",
            assessment: null,
            canRetry: false,
        }
    }
    if (!response.ok) throw new Error(`Assessment failed (HTTP ${response.status})`)
    return response.json()
}

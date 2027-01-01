import { useContext, useEffect, useRef, useState, type ReactNode } from "react"
import "./PracticePage.css"
import CoachFox from "./CoachFox"
import RecorderControl, { MicrophoneIcon } from "./RecorderControl"
import RecordingPlayback from "./RecordingPlayback"
import { checkSample, guestSeconds, guestBytes, useGuestTrial } from "./guestTrial"
import { useCheckAllowance } from "./useCheckAllowance"
import { maxRecordingSeconds, maxUploadBytes, prefetchToken, requestAssessment, startRecording, type CheckAction } from "./recording"
import { completedTake, PracticeActivity } from "./practiceActivity"
import type { RetakeOrigin } from "./retake"
import { instantRecorder, pressFeedback } from "./recorderInteraction"
import type { WordTiming } from "./wordAudio"

export type RecorderStatus = "idle" | "starting" | "recording" | "stopping" | "analysing"
export type WordScore = WordTiming & {
    word: string
    accuracy: number
    errorType: string
    phonemes: { phoneme: string; accuracy: number }[]
}

type Recording = {
    audio: Blob
    url: string
    takeId: string
    action?: CheckAction
    checked: boolean
    token?: ReturnType<typeof prefetchToken>
}
type PassageRecorderProps = {
    uploadsEnabled: boolean
    guestTrial: boolean
    hasFeedback: boolean
    cue?: string
    listeningCard?: ReactNode
    onTakeCaptured: (timedOut: boolean) => void
    passage: string
    status: RecorderStatus
    selectAudio: (audio: HTMLAudioElement | null) => void
    onTakeStart: () => void
    onStatusChange: (status: RecorderStatus) => void
    onWordScores: (scores: WordScore[], take?: Blob) => void
    children?: ReactNode
}

export default function PassageRecorder({
    passage, status, guestTrial, uploadsEnabled, hasFeedback, cue, listeningCard, selectAudio,
    onTakeStart, onTakeCaptured, onStatusChange, onWordScores, children,
}: PassageRecorderProps) {
    const count = useContext(PracticeActivity)
    const recorderRef = useRef<ReturnType<typeof startRecording> | null>(null)
    const captureRef = useRef<AbortController | null>(null)
    const assessmentRef = useRef<AbortController | null>(null)
    const againRef = useRef<HTMLButtonElement>(null)
    const { remaining, afterCheck } = useCheckAllowance(uploadsEnabled)
    const guest = useGuestTrial(guestTrial)
    const maxSeconds = guestTrial ? guestSeconds : maxRecordingSeconds
    const canCheck = uploadsEnabled || (guestTrial && guest.status === "available")
    const [retake, setRetake] = useState<RetakeOrigin | null>(null)
    const [recording, setRecording] = useState<Recording | null>(null)
    const [microphoneStream, setMicrophoneStream] = useState<MediaStream | null>(null)
    const [notice, setNotice] = useState("")

    const audioUrl = recording?.url
    // Keep the previous take for cancellation or failure, never for a pending player.
    const stopping = status === "stopping"
    const take = status === "idle" || status === "starting" ? recording : null
    const showReview = stopping || !!take
    const action = stopping ? "check" : recording?.action
    const outOfChecks = action === "check" && remaining === 0
    const preparingCheck = guestTrial && guest.status === "loading"
    const preview = showReview && (canCheck || preparingCheck) && !!action && !outOfChecks
    const playback = showReview && (
        <RecordingPlayback take={take} compact={preview} disabled={status !== "idle"} selectAudio={selectAudio}>
            <div className="recording-review">
                {!hasFeedback && <CoachFox pose="resting" />}
                <h2>Your recording</h2>
                {hasFeedback && <div role="status">{notice}</div>}
            </div>
        </RecordingPlayback>
    )

    useEffect(() => {
        return () => {
            if (audioUrl) {
                URL.revokeObjectURL(audioUrl)
            }
        }
    }, [audioUrl])

    async function handleStartRecording() {
        selectAudio(null)
        onStatusChange("starting")
        const capture = new AbortController()
        captureRef.current = capture
        let stream: MediaStream | null = null

        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true })
            if (capture.signal.aborted) {
                stream.getTracks().forEach(track => track.stop())
                return
            }
            let pendingToken: ReturnType<typeof prefetchToken> | undefined
            recorderRef.current = startRecording(new MediaRecorder(stream), (audio, timedOut) => {
                captureRef.current = null
                recorderRef.current = null
                setMicrophoneStream(null)
                if (!audio) {
                    capture.abort()
                    setRetake(null)
                    setNotice("We couldn’t capture your recording. Please try again.")
                    onStatusChange("idle")
                    return
                }

                // Only a completed take replaces the last recording and its feedback.
                onTakeCaptured(timedOut)
                if (!timedOut) void count?.(completedTake(!!recording && !recording.checked, !!recording && !!cue))
                const tooLarge = audio.size > (guestTrial ? guestBytes : maxUploadBytes)
                const eligible = (uploadsEnabled || guestTrial) && !timedOut && !tooLarge
                setRecording({
                    audio, url: URL.createObjectURL(audio), takeId: crypto.randomUUID(),
                    action: eligible ? "check" : undefined, checked: false, token: pendingToken,
                })
                setNotice(timedOut
                    ? guestTrial ? "Time’s up. This take stayed local. Record again and tap Stop before 20 seconds to check it."
                    : `Recording stopped at ${maxSeconds} seconds. This take stayed in your browser.`
                    : (uploadsEnabled || guestTrial) && tooLarge ? `This recording is over ${guestTrial ? 2 : 5} MiB. Record a shorter take to check it.` : "")
                setRetake(null)
                onStatusChange("idle")
            }, maxSeconds)
            if (uploadsEnabled) pendingToken = prefetchToken(capture.signal)
            void count?.(recording ? "retake" : "record", pendingToken)
            // Cancel restores the review scroll even when no animation is needed.
            const again = againRef.current
            setRetake(again ? {
                scrollY: window.scrollY,
                button: instantRecorder.matches ? undefined : again.getBoundingClientRect(),
            } : null)
            setMicrophoneStream(stream)
            onTakeStart()
            onStatusChange("recording")
        } catch (error) {
            capture.abort()
            captureRef.current = null
            stream?.getTracks().forEach((track) => track.stop())
            setMicrophoneStream(null)
            onStatusChange("idle")
            setNotice("Could not start recording. Check your microphone permissions.")
            console.error("Could not start recording:", error)
        }
    }

    function handleStopRecording() {
        if (!recorderRef.current) return
        onStatusChange("stopping")
        recorderRef.current.stop()
    }

    function handleCancelRecording() {
        if (!recorderRef.current) return
        captureRef.current?.abort()
        captureRef.current = null
        recorderRef.current.discard()
        recorderRef.current = null
        setMicrophoneStream(null)
        setRetake(null)
        onStatusChange("idle")
        requestAnimationFrame(() => {
            if (retake && againRef.current) window.scrollTo({ top: retake.scrollY, behavior: "instant" })
            againRef.current?.focus({ preventScroll: true })
        })
    }

    useEffect(() => {
        function handleBeforeUnload(event: BeforeUnloadEvent) {
            if (recorderRef.current) {
                event.preventDefault()
                event.returnValue = ""
            }
        }
        window.addEventListener("beforeunload", handleBeforeUnload)
        return () => {
            window.removeEventListener("beforeunload", handleBeforeUnload)
            captureRef.current?.abort()
            assessmentRef.current?.abort()
            recorderRef.current?.discard()
            recorderRef.current = null
        }
    }, [])

    async function analyseRecording() {
        if (!recording || !preview || !canCheck || status !== "idle" || assessmentRef.current) return

        const controller = new AbortController()
        const { audio, token, takeId } = recording
        selectAudio(null)
        assessmentRef.current = controller
        onStatusChange("analysing")
        setNotice("")
        try {
            // Start immediately. A fast response can arrive mid-transition.
            const transition = window.matchMedia("(prefers-reduced-motion: reduce)").matches
                ? undefined
                : new Promise(resolve => window.setTimeout(resolve, 180))
            if (guestTrial) {
                const result = await checkSample(audio, controller.signal, guest.token).finally(() => transition)
                if (controller.signal.aborted) return
                guest.setStatus(result.status)
                onWordScores(result.assessment?.words ?? [], audio)
                const renewable = result.status === "busy" || result.status === "session"
                setRecording({ ...recording, checked: result.status === "used", token: undefined,
                    action: renewable ? "check" : undefined })
                setNotice(renewable ? "" : result.message)
                return
            }
            const result = await requestAssessment(audio, passage, controller.signal, { action, takeId, token })
                .finally(() => transition)
            if (controller.signal.aborted) return
            if (result.accepted && !recording.checked) void count?.("check")
            onWordScores(result.assessment?.words ?? [], audio)
            afterCheck(!!result.exhausted)
            setRecording({
                ...recording, action: result.exhausted ? "check" : result.next,
                checked: recording.checked || !!result.accepted, token: undefined,
            })
            setNotice(result.exhausted ? "" : result.message)
        } catch {
            if (!controller.signal.aborted) {
                if (guestTrial) {
                    guest.refresh()
                    setRecording({ ...recording, token: undefined })
                    setNotice("We couldn’t confirm your check. Your audio won’t be resent automatically.")
                    return
                }
                afterCheck(false)
                setRecording({ ...recording, token: undefined })
                setNotice("We couldn’t send this take. No new check used. Please try again.")
            }
        } finally {
            assessmentRef.current = null
            if (!controller.signal.aborted) {
                onStatusChange("idle")
            }
        }
    }

    const actions = (
        <>
            <button ref={againRef} type="button" className={preview ? undefined : "start-recording"} {...pressFeedback}
                onClick={handleStartRecording} disabled={status !== "idle"}>
                {preview ? (
                    <svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor"
                        strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M3 10a9 9 0 1 1 2.5 8M3 4v6h6" />
                    </svg>
                ) : <MicrophoneIcon />}
                <span className="retake-label">
                    <span>Record again</span>
                    {status === "starting" && <span>Starting…</span>}
                </span>
            </button>
            {children}
        </>
    )

    return (
        <section className="recorder-section">
            {showReview && !preview ? (
                <>
                    {playback}
                    <div className="recorder-actions has-recording">{actions}</div>
                </>
            ) : (
                <>
                    <RecorderControl retake={retake} cue={cue} listeningCard={listeningCard} status={status} stream={microphoneStream}
                        onStart={handleStartRecording} onStop={handleStopRecording}
                        onCancel={handleCancelRecording} uploadsEnabled={canCheck} maxSeconds={maxSeconds}
                        preparingCheck={preparingCheck}
                        preview={preview ? playback : null} action={action} onCheck={analyseRecording}>
                        {preview && (
                            <div className="preview-actions">
                                <div className="check-cost" id="check-cost">
                                    {preparingCheck ? "Waiting for the server. Your recording is safe here."
                                        : guestTrial ? "Free check · Audio and text go to Azure Speech"
                                        : action === "recover" ? "Won’t resend audio or use a check"
                                        : action === "retry" ? "Resends audio · No extra check"
                                        : remaining === null ? "Admin · No daily limit" : "Uses 1 check"}
                                    {action === "check" && typeof remaining === "number" && ` · ${remaining} left today`}
                                </div>
                                <div className="preview-options">{actions}</div>
                            </div>
                        )}
                    </RecorderControl>
                    {!showReview && (status === "idle" || status === "starting") && (
                        <div className="recorder-navigation" aria-hidden={status !== "idle"} inert={status !== "idle"}>
                            {children}
                            {guestTrial ? (
                                <div className="assessment-note">
                                    <p>Stop within {guestSeconds} seconds. Only <strong>Check pronunciation</strong> sends
                                        your audio and the sample to Microsoft Azure Speech.</p>
                                    <details className="recording-privacy">
                                        <summary>How the free check works</summary>
                                        <p>Record and replay locally as often as you like. Once sent for assessment, the
                                            check is used even if no speech is detected or the service fails.</p>
                                        <p>We delete temporary audio after processing. A one-year cookie and a server record
                                            of its random ID, time and outcome limit repeat checks. Admins see totals only.</p>
                                    </details>
                                </div>
                            ) : uploadsEnabled ? (
                                <div className="assessment-note">
                                    <p>Your take stays in this browser until you select <strong>Check pronunciation</strong>. Up to {maxRecordingSeconds} seconds and 5 MiB.</p>
                                    <details className="recording-privacy">
                                        <summary>How we use your voice</summary>
                                        <p>AccentSteps sends your audio and the passage to Microsoft Azure Speech to assess
                                            pronunciation. For coaching tips, OpenAI receives a word and its target sound.</p>
                                        <p>Our server deletes temporary audio after processing. Your playback copy stays in this
                                            browser. We keep daily usage counts with your account.</p>
                                        <p>To recover a lost result, we keep the transcript and scores in server memory for up to
                                            15 minutes. A take ID protects your check for 24 hours. Only <strong>Retry check</strong>
                                            {" "}resends audio after a speech service failure.</p>
                                        {count && <p>We count starts (including cancellations), completed recordings,
                                            local and guided retakes, checks, example plays and comparisons available or
                                            played. Admins see group totals for the last 30 days. These counts contain no audio.</p>}
                                        <p>You can record again or skip a passage without uploading. If the timer stops your
                                            recording, it stays local. For data questions or deletion, reply to your invitation email.</p>
                                    </details>
                                </div>
                            ) : (
                                <p className="assessment-note">Record up to {maxRecordingSeconds} seconds. Your audio stays in this browser.
                                    Sign in as a beta tester for AI feedback.</p>
                            )}
                        </div>
                    )}
                </>
            )}
            {guestTrial && !hasFeedback && status === "idle" && !preview && (
                <div className="assessment-note" role="status">
                    {(!notice || guest.status === "loading") && guest.message}
                    {(guest.status === "busy" || guest.status === "offline" || guest.status === "session") && (
                        <button className="retry-feedback" type="button" onClick={() => {
                            setNotice("")
                            guest.refresh()
                        }}>Check availability</button>
                    )}
                </div>
            )}
            {!hasFeedback && (
                <div className="assessment-status" role="status" aria-atomic="true">
                    {status === "idle" && (outOfChecks
                        ? "No checks left today. Keep practising locally. Checks reset at midnight UTC."
                        : notice)}
                </div>
            )}
        </section>
    )
}

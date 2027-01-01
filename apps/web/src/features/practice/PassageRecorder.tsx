import { useContext, useEffect, useRef, useState, type ReactNode } from "react"
import "./PracticePage.css"
import CoachFox from "./CoachFox"
import RecorderControl, { MicrophoneIcon, MobileRetake } from "./RecorderControl"
import RecordingPlayback from "./RecordingPlayback"
import { checkSample, guestSeconds, guestBytes, useGuestTrial } from "./guestTrial"
import { useCheckAllowance } from "./useCheckAllowance"
import { maxRecordingSeconds, maxUploadBytes, prefetchToken, requestAssessment, startRecording, type CheckAction } from "./recording"
import { completedTake, PracticeActivity } from "./practiceActivity"
import type { RetakeOrigin } from "./retake"
import { instantRecorder, pressFeedback, useCheckGuard } from "./recorderInteraction"
import type { WordTiming } from "./wordAudio"

export type RecorderStatus = "idle" | "starting" | "recording" | "stopping" | "analysing"
export type WordScore = WordTiming & {
    word: string
    accuracy: number
    errorType: string
    phonemes: { phoneme: string; accuracy: number }[]
}

type Recording = {
    number: number
    audio: Blob
    url: string
    takeId: string
    action?: CheckAction
    checked: boolean
    token?: ReturnType<typeof prefetchToken>
}
export type WordControls = {
    audio?: Blob
    notice: string
    start: () => void
    stop: () => void
    cancel: () => void
    checkButton: ReactNode
    settling: boolean
}

function WordLayout({ render, ...controls }: WordControls & { render: (controls: WordControls) => ReactNode }) {
    return render(controls)
}

type PassageRecorderProps = {
    renderWord?: (controls: WordControls) => ReactNode
    uploadsEnabled: boolean
    guestTrial: boolean
    hasFeedback: boolean
    mobileReview: boolean
    cue?: string
    listeningCard?: ReactNode
    onTakeCaptured: (timedOut: boolean) => void
    passage: string
    status: RecorderStatus
    selectAudio: (audio: HTMLAudioElement | null) => void
    onTakeStart?: () => void
    onStatusChange: (status: RecorderStatus) => void
    onWordScores?: (scores: WordScore[], take: Blob, takeNumber: number) => void
    onNext?: () => void
}

export default function PassageRecorder({
    renderWord, passage, status, guestTrial, uploadsEnabled, hasFeedback, mobileReview, cue, listeningCard, selectAudio,
    onTakeStart, onTakeCaptured, onStatusChange, onWordScores, onNext,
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
    const check = useCheckGuard(analyseRecording)

    const audioUrl = recording?.url
    // Keep the previous take for cancellation or failure, never for a pending player.
    const stopping = status === "stopping"
    const take = status === "idle" || status === "starting" ? recording : null
    const showReview = stopping || !!take
    const action = stopping ? "check" : recording?.action
    const outOfChecks = action === "check" && remaining === 0
    const preparingCheck = guestTrial && guest.status === "loading"
    const preview = showReview && (canCheck || preparingCheck) && !!action && !outOfChecks
    const compact = preview && !mobileReview
    const playback = (showReview || mobileReview) && (
        <RecordingPlayback key={stopping ? "pending" : audioUrl} take={stopping ? null : recording}
            compact={compact} disabled={status !== "idle"} selectAudio={selectAudio}>
            <div className="recording-review">
                {!hasFeedback && !mobileReview && <CoachFox pose="resting" />}
                <h2>{mobileReview && !hasFeedback ? "New recording" : "Your recording"}</h2>
                {mobileReview ? (
                    <span role="status">{hasFeedback ? notice?.replace(/^Pronunciation score: (\d+\/100)\.$/, "Overall $1")
                        : stopping ? "Preparing playback…" : "Local playback"}</span>
                ) : hasFeedback && <div role="status">{notice}</div>}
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
                    number: (recording?.number ?? 0) + 1,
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
            onTakeStart?.()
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
        check.guardRelease("stop")
        onStatusChange("stopping")
        recorderRef.current.stop()
    }

    function handleCancelRecording() {
        if (!recorderRef.current) return
        if (mobileReview || renderWord) check.guardRelease("cancel")
        captureRef.current?.abort()
        captureRef.current = null
        recorderRef.current.discard()
        recorderRef.current = null
        setMicrophoneStream(null)
        setRetake(null)
        onStatusChange("idle")
        requestAnimationFrame(() => {
            if (retake && againRef.current) {
                const smooth = mobileReview && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
                window.scrollTo({ top: retake.scrollY, behavior: smooth ? "smooth" : "instant" })
            }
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
                onWordScores?.(result.assessment?.words ?? [], audio, recording.number)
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
            onWordScores?.(result.assessment?.words ?? [], audio, recording.number)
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

    const nextPassage = (
        <button type="button" className="next-passage" disabled={status !== "idle" || check.cancelled} onClick={onNext}>
            Next passage <span aria-hidden="true">→</span>
        </button>
    )
    const actions = (
        <>
            <button ref={againRef} type="button" className={compact ? undefined : "start-recording"} {...pressFeedback}
                onClick={handleStartRecording} disabled={status !== "idle" || (mobileReview && check.settling)}>
                {compact ? (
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
            {nextPassage}
        </>
    )

    const checkCost = (
        <div className="check-cost" id="check-cost">
            {preparingCheck ? "Waiting for the server. Your recording is safe here."
                : guestTrial ? "Free check · Audio and text go to Azure Speech"
                : action === "recover" ? "Won’t resend audio or use a check"
                : action === "retry" ? "Resends audio · No extra check"
                : remaining === null ? "Admin · No daily limit" : "Uses 1 check"}
            {action === "check" && typeof remaining === "number" && ` · ${remaining} left today`}
        </div>
    )
    // The daily word layout shares the exact capture, cost, recovery and upload path.
    if (renderWord) return <WordLayout render={renderWord} audio={recording?.audio}
        notice={outOfChecks ? "No checks left today. Keep practising locally. Checks reset at midnight UTC." : notice}
        start={handleStartRecording} stop={handleStopRecording} cancel={handleCancelRecording}
        settling={check.settling || check.cancelled}
        checkButton={(preview || status === "analysing") && (
            <div className="pip-check">
                <button type="button" aria-describedby="check-cost" {...check.handlers}
                    disabled={status !== "idle" || check.settling || check.cancelled}>
                    {status === "analysing" ? "Checking…" : action === "recover" ? "Get result"
                        : action === "retry" ? "Retry check" : "Check pronunciation"}
                </button>
                {checkCost}
            </div>
        )}
    />

    const recordingInPlace = mobileReview && status === "recording"
    return (
        <section className="recorder-section">
            {mobileReview ? (
                <>
                    {/* Preserve the paused player and seek position until the take is discarded or stopped. */}
                    <div className="retake-playback" hidden={recordingInPlace}>{playback}</div>
                    {recordingInPlace ? (
                        <MobileRetake stream={microphoneStream} maxSeconds={maxSeconds} cue={cue}
                            takeNumber={(recording?.number ?? 0) + 1} uploadsEnabled={canCheck}
                            onStop={handleStopRecording} onCancel={handleCancelRecording} />
                    ) : (
                        <div className="recorder-actions has-recording">
                            {(preview || status === "analysing") && (
                                <div className="retake-check">
                                    <button type="button" aria-describedby="check-cost" {...check.handlers}
                                        disabled={status !== "idle" || check.settling || preparingCheck}>
                                        {status === "analysing" ? "Checking…" : "Check pronunciation"}
                                    </button>
                                    {checkCost}
                                </div>
                            )}
                            {actions}
                        </div>
                    )}
                </>
            ) : showReview && !preview ? (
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
                        preview={preview ? playback : null} action={action} check={check}>
                        {preview && (
                            <div className="preview-actions">
                                {checkCost}
                                <div className="preview-options">{actions}</div>
                            </div>
                        )}
                    </RecorderControl>
                    {!showReview && (status === "idle" || status === "starting") && (
                        <div className="recorder-navigation" aria-hidden={status !== "idle"} inert={status !== "idle"}>
                            {nextPassage}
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
                                        <p>To plan reviews, we save which lesson words and sounds you passed or need
                                            to practise, the target accent, local date, take ID and review schedule with your account.
                                            Deleting your account removes this history.</p>
                                        <p>To recover a lost result, we keep the transcript and scores in server memory for up to
                                            15 minutes. A check receipt lasts 24 hours. Only <strong>Retry check</strong>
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
            {guestTrial && !hasFeedback && !mobileReview && status === "idle" && !preview && (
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

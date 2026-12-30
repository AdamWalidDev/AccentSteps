import { useContext, useEffect, useRef, useState, type ReactNode } from "react"
import "./PracticePage.css"
import CoachFox from "./CoachFox"
import RecorderControl, { MicrophoneIcon } from "./RecorderControl"
import Waveform from "./Waveform"
import { maxRecordingSeconds, prefetchToken, requestAssessment, startRecording } from "./recording"
import { PracticeActivity } from "./practiceActivity"
import type { RetakeOrigin } from "./retake"
import type { WordTiming } from "./wordAudio"

export type RecorderStatus = "idle" | "starting" | "recording" | "analysing"
export type WordScore = WordTiming & {
    word: string
    accuracy: number
    errorType: string
    phonemes: { phoneme: string; accuracy: number }[]
}

type Recording = { audio: Blob; passage: string; url: string }
type Notice = { message: string; canRetry?: boolean }
type PassageRecorderProps = {
    uploadsEnabled: boolean
    hasFeedback: boolean
    passage: string
    status: RecorderStatus
    selectAudio: (audio: HTMLAudioElement | null) => void
    onTakeStart: () => void
    onStatusChange: (status: RecorderStatus) => void
    onWordScores: (scores: WordScore[], take?: Blob) => void
    children?: ReactNode
}

function formatTime(seconds: number, showTenths: boolean): string {
    if (!Number.isFinite(seconds)) return "--:--"
    if (showTenths) return `0:${seconds.toFixed(1).padStart(4, "0")}`

    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = Math.floor(seconds % 60)
    return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`
}

export default function PassageRecorder({
    passage, status, uploadsEnabled, hasFeedback, selectAudio, onTakeStart, onStatusChange, onWordScores, children,
}: PassageRecorderProps) {
    const count = useContext(PracticeActivity)
    const recorderRef = useRef<ReturnType<typeof startRecording> | null>(null)
    const captureRef = useRef<AbortController | null>(null)
    const assessmentRef = useRef<AbortController | null>(null)
    const againRef = useRef<HTMLButtonElement>(null)
    const audioRef = useRef<HTMLAudioElement>(null)
    const [retake, setRetake] = useState<RetakeOrigin | null>(null)
    const [recording, setRecording] = useState<Recording | null>(null)
    const [microphoneStream, setMicrophoneStream] = useState<MediaStream | null>(null)
    const [notice, setNotice] = useState<Notice>()
    const [isPlaying, setIsPlaying] = useState(false)
    const [currentTime, setCurrentTime] = useState(0)
    const [duration, setDuration] = useState(0)

    const audioUrl = recording?.url
    const audioBlob = recording?.passage === passage ? recording.audio : null
    const showReview = audioBlob !== null && status !== "analysing" && status !== "recording"
    const progress = duration > 0 ? currentTime / duration : 0
    const showTenths = duration > 0 && duration < 1
    const elapsedLabel = formatTime(currentTime, showTenths)
    const durationLabel = formatTime(duration, showTenths)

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
                    setNotice({ message: "We couldn’t capture your recording. Please try again." })
                    onStatusChange("idle")
                    return
                }

                // Only a completed take replaces the last recording and its feedback.
                onWordScores([])
                setNotice(undefined)
                setRecording({ audio, passage, url: URL.createObjectURL(audio) })
                if (timedOut) {
                    capture.abort()
                    setNotice({ message: `Recording stopped at ${maxRecordingSeconds} seconds. This take stayed in your browser.` })
                } else if (uploadsEnabled) {
                    void analyseRecording(audio, capture, pendingToken)
                    return
                }
                setRetake(null)
                onStatusChange("idle")
            })
            if (uploadsEnabled) pendingToken = prefetchToken(capture.signal)
            void count?.(audioBlob ? "retake" : "record", pendingToken)
            // Measure only after permission succeeds, before removing playback and feedback.
            const button = againRef.current?.getBoundingClientRect()
            setRetake(button ? { button, scrollY: window.scrollY } : null)
            setCurrentTime(0)
            setDuration(0)
            setMicrophoneStream(stream)
            onTakeStart()
            onStatusChange("recording")
        } catch (error) {
            capture.abort()
            captureRef.current = null
            stream?.getTracks().forEach((track) => track.stop())
            setMicrophoneStream(null)
            onStatusChange("idle")
            setNotice({ message: "Could not start recording. Check your microphone permissions.", canRetry: notice?.canRetry })
            console.error("Could not start recording:", error)
        }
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

    function handleStopRecording() {
        if (!recorderRef.current) return
        if (uploadsEnabled) onStatusChange("analysing")
        recorderRef.current.stop()
    }

    async function handlePlayPause() {
        const audio = audioRef.current
        if (!audio) return

        try {
            if (audio.paused) {
                selectAudio(audio)
                await audio.play()
            } else {
                audio.pause()
            }
        } catch (error) {
            if (error instanceof DOMException && error.name === "AbortError") return
            console.error("Could not control playback:", error)
        }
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

    async function analyseRecording(
        audio: Blob, controller = new AbortController(), pendingToken?: ReturnType<typeof prefetchToken>,
    ) {
        if (!uploadsEnabled || assessmentRef.current) return

        selectAudio(null)
        assessmentRef.current = controller
        onStatusChange("analysing")
        setNotice(undefined)
        try {
            // Start the upload immediately. A fast response can arrive mid-transition.
            const transition = window.matchMedia("(prefers-reduced-motion: reduce)").matches
                ? undefined
                : new Promise(resolve => window.setTimeout(resolve, 300))
            const result = await requestAssessment(audio, passage, controller.signal, pendingToken).finally(() => transition)
            if (controller.signal.aborted) return
            onWordScores(result.assessment?.words ?? [], audio)
            setNotice({ message: result.message, canRetry: result.canRetry })
        } catch {
            if (!controller.signal.aborted) {
                setNotice({ message: "We couldn’t assess this recording.", canRetry: true })
            }
        } finally {
            assessmentRef.current = null
            if (!controller.signal.aborted) {
                setRetake(null)
                onStatusChange("idle")
            }
        }
    }

    return (
        <section className="recorder-section">
            {showReview && audioUrl && (
                <>
                    <div className="recording-review">
                        {!hasFeedback && <CoachFox pose="resting" />}
                        <h2>Your recording</h2>
                        {hasFeedback && <div role="status">{notice?.message}</div>}
                    </div>
                    <div className="playback-row">
                        <button
                            type="button"
                            className="play-pause"
                            onClick={handlePlayPause}
                            aria-label={isPlaying ? "Pause recording" : "Play recording"}
                        >
                            <svg
                                width="24"
                                height="24"
                                viewBox="0 0 24 24"
                                fill="currentColor"
                                aria-hidden="true"
                            >
                                {isPlaying ? (
                                    <>
                                        <rect x="6" y="4" width="4" height="16" rx="1" />
                                        <rect x="14" y="4" width="4" height="16" rx="1" />
                                    </>
                                ) : (
                                    <path d="M7 4L20 12L7 20Z" />
                                )}
                            </svg>
                        </button>
                        <div className="recording-waveform">
                            <Waveform audioBlob={audioBlob} progress={progress} onDuration={setDuration} />
                            <input type="range" min="0" max={duration} step="0.1" value={currentTime}
                                disabled={duration <= 0 || status !== "idle"}
                                aria-label="Seek in your recording" title="Tap to jump"
                                aria-valuetext={`${elapsedLabel} of ${durationLabel}`}
                                onChange={event => {
                                    const time = event.currentTarget.valueAsNumber
                                    if (audioRef.current) audioRef.current.currentTime = time
                                    setCurrentTime(time)
                                }} />
                        </div>
                        <span>{elapsedLabel} / {durationLabel}</span>
                    </div>
                    <audio
                        onTimeUpdate={(event) => setCurrentTime(event.currentTarget?.currentTime)}
                        onDurationChange={event => {
                            const seconds = event.currentTarget.duration
                            if (Number.isFinite(seconds)) setDuration(seconds)
                        }}
                        ref={audioRef}
                        src={audioUrl}
                        onLoadStart={() => setIsPlaying(false)}
                        onPlay={() => setIsPlaying(true)}
                        data-playing={isPlaying}
                        onPause={() => setIsPlaying(false)}
                        onEnded={() => setIsPlaying(false)}
                        onError={() => setIsPlaying(false)}
                    />
                </>
            )}
            {!hasFeedback && (
                <div className="assessment-status" role="status" aria-atomic="true">
                    {status === "idle" && notice?.message}
                </div>
            )}
            {uploadsEnabled && showReview && notice?.canRetry && (
                <button type="button" className="retry-assessment" disabled={status !== "idle"}
                    onClick={() => analyseRecording(audioBlob)}>
                    Retry assessment
                </button>
            )}
            {showReview ? (
                <div className="recorder-actions has-recording">
                    <button ref={againRef} type="button" className="start-recording" onClick={handleStartRecording}
                        disabled={status === "starting"}>
                        <MicrophoneIcon />
                        <span className="retake-label">
                            <span>Record again</span>
                            {status === "starting" && <span>Starting…</span>}
                        </span>
                    </button>
                    {children}
                </div>
            ) : (
                <>
                    <RecorderControl retake={retake} status={status} stream={microphoneStream}
                        onStart={handleStartRecording} onStop={handleStopRecording} onCancel={handleCancelRecording}
                        uploadsEnabled={uploadsEnabled} />
                    <div className="recorder-navigation" aria-hidden={status !== "idle"} inert={status !== "idle"}>
                        {children}
                        {uploadsEnabled ? (
                            <div className="assessment-note">
                                <p>Press Stop to send your recording for feedback. Up to {maxRecordingSeconds} seconds and 5 MiB.</p>
                                <details className="recording-privacy">
                                    <summary>How we use your voice</summary>
                                    <p>AccentSteps sends your audio and the passage to Microsoft Azure Speech to assess
                                        pronunciation. For coaching tips, OpenAI receives a word and its target sound.</p>
                                    <p>Our server deletes temporary audio after processing. Your playback copy stays in this
                                        browser. We keep daily usage counts with your account.</p>
                                    {count && <p>We use daily counts of recording starts (including cancelled takes),
                                        example plays and comparisons to see how often people return. Admins see
                                        group totals for the last 30 days.</p>}
                                    <p>To practise without uploading, sign out on the lessons page. If the timer stops your
                                        recording, it stays local. For data questions or deletion, reply to your invitation email.</p>
                                </details>
                            </div>
                        ) : (
                            <p className="assessment-note">Record up to {maxRecordingSeconds} seconds. Your audio stays in this browser.
                                Sign in as a beta tester for AI feedback.</p>
                        )}
                    </div>
                </>
            )}
        </section>
    )
}

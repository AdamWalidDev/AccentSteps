import { useEffect, useRef, useState, type ReactNode } from "react"
import "./PracticePage.css"
import RecorderControl, { MicrophoneIcon } from "./RecorderControl"
import Waveform from "./Waveform"
import { prefetchToken, requestAssessment, startRecording } from "./recording"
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
    passage: string
    status: RecorderStatus
    selectAudio: (audio: HTMLAudioElement | null) => void
    onTakeStart: () => void
    onStatusChange: (status: RecorderStatus) => void
    onWordScores: (scores: WordScore[], take?: Blob) => void
    children?: ReactNode
}

function formatTime(seconds: number): string {
    if (!Number.isFinite(seconds)) return "--:--"

    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = Math.floor(seconds % 60)
    return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`
}

export default function PassageRecorder({
    passage, status, uploadsEnabled, selectAudio, onTakeStart, onStatusChange, onWordScores, children,
}: PassageRecorderProps) {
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

    const isAnalysing = status === "analysing"
    const audioUrl = recording?.url
    const audioBlob = recording?.passage === passage ? recording.audio : null
    const showReview = audioBlob !== null && !isAnalysing
    const progress = duration > 0 ? currentTime / duration : 0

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
            recorderRef.current = startRecording(new MediaRecorder(stream), audio => {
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

                setRecording({ audio, passage, url: URL.createObjectURL(audio) })
                if (uploadsEnabled) void analyseRecording(audio, capture, pendingToken)
                else {
                    setRetake(null)
                    onStatusChange("idle")
                }
            })
            if (uploadsEnabled) pendingToken = prefetchToken(capture.signal)
            // Measure only after permission succeeds, before removing playback and feedback.
            const button = againRef.current?.getBoundingClientRect()
            setRetake(button ? { button, scrollY: window.scrollY } : null)
            setNotice(undefined)
            setMicrophoneStream(stream)
            setRecording(null)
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
            {!uploadsEnabled && (
                <p>You can record and replay in this browser. AI feedback is available to signed-in beta testers and admins.</p>
            )}
            {showReview && audioUrl && (
                <>
                    <h2>Your Recording</h2>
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
                        <Waveform audioBlob={audioBlob} progress={progress} />
                        <span>{formatTime(currentTime)} / {formatTime(duration)}</span>
                    </div>
                    <audio
                        onTimeUpdate={(event) => setCurrentTime(event.currentTarget?.currentTime)}
                        onDurationChange={(event) => setDuration(event.currentTarget?.duration)}
                        ref={audioRef}
                        src={audioUrl}
                        onLoadStart={() => {
                            setIsPlaying(false)
                            setCurrentTime(0)
                            setDuration(0)
                        }}
                        onPlay={() => setIsPlaying(true)}
                        onPause={() => setIsPlaying(false)}
                        onEnded={() => setIsPlaying(false)}
                        onError={() => setIsPlaying(false)}
                    />
                </>
            )}
            <div className="assessment-status" role="status" aria-atomic="true">
                {notice?.message}
            </div>
            {uploadsEnabled && audioBlob && notice?.canRetry && (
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
                        onStart={handleStartRecording} onStop={handleStopRecording} />
                    <div className="recorder-navigation" aria-hidden={status !== "idle"}>
                        {children}
                        {uploadsEnabled && (
                            <p className="assessment-note">When you stop, your recording is sent for feedback.</p>
                        )}
                    </div>
                </>
            )}
        </section>
    )
}

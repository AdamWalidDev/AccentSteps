import { useEffect, useRef, useState, type ReactNode } from "react"
import "./PracticePage.css"
import IdleWaveform from "./IdleWaveform"
import Waveform from "./Waveform"
import { requestAssessment, startRecording } from "./recording"
import type { WordTiming } from "./wordAudio"

const uploadsEnabled = import.meta.env.DEV || import.meta.env.VITE_ENABLE_UPLOAD === "true"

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
    passage: string
    status: RecorderStatus
    selectAudio: (audio: HTMLAudioElement | null) => void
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

function AnalysisIndicator() {
    const indicator = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        indicator.current?.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "instant" : "smooth" })
    }, [])

    return (
        <div className="analysing" ref={indicator}>
            <div className="analysis-ring" aria-hidden="true">
                <svg viewBox="0 0 100 100" fill="none" strokeWidth="6.5" focusable="false">
                    <circle cx="50" cy="50" r="46.5" stroke="#ffe7d2" />
                    <circle
                        cx="50" cy="50" r="46.5" stroke="currentColor"
                        pathLength="100" strokeDasharray="66 34" strokeLinecap="round"
                        transform="rotate(-90 50 50)"
                    />
                </svg>
                {[12, 22, 34, 22, 12].map((height, index) => (
                    <span key={index} style={{ height: `${height}%`, animationDelay: `${index * 120}ms` }} />
                ))}
            </div>
            <strong>Analyzing your recording</strong>
            <span>Checking your pronunciation…</span>
        </div>
    )
}

function RecordingTimer() {
    const [elapsedSeconds, setElapsedSeconds] = useState(0)

    useEffect(() => {
        const startedAt = performance.now()
        const interval = window.setInterval(() => {
            setElapsedSeconds(Math.floor((performance.now() - startedAt) / 1000))
        }, 250)

        return () => window.clearInterval(interval)
    }, [])

    return (
        <span className="recording-timer" role="timer" aria-label="Recording time">
            Recording {formatTime(elapsedSeconds)}
        </span>
    )
}

export default function PassageRecorder({ passage, status, selectAudio, onStatusChange, onWordScores, children }: PassageRecorderProps) {
    const recorderRef = useRef<ReturnType<typeof startRecording> | null>(null)
    const assessmentRef = useRef<AbortController | null>(null)
    const audioRef = useRef<HTMLAudioElement>(null)
    const [recording, setRecording] = useState<Recording | null>(null)
    const [microphoneStream, setMicrophoneStream] = useState<MediaStream | null>(null)
    const [notice, setNotice] = useState<Notice>()
    const [isPlaying, setIsPlaying] = useState(false)
    const [currentTime, setCurrentTime] = useState(0)
    const [duration, setDuration] = useState(0)

    const isRecording = status === "recording"
    const isAnalysing = status === "analysing"
    const audioUrl = recording?.url
    const audioBlob = recording?.passage === passage ? recording.audio : null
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
        setNotice(undefined)
        let stream: MediaStream | null = null

        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true })
            recorderRef.current = startRecording(new MediaRecorder(stream), audio => {
                recorderRef.current = null
                setMicrophoneStream(null)
                if (!audio) {
                    setNotice({ message: "We couldn’t capture your recording. Please try again." })
                    onStatusChange("idle")
                    return
                }

                setRecording({ audio, passage, url: URL.createObjectURL(audio) })
                if (uploadsEnabled) void analyseRecording(audio)
                else onStatusChange("idle")
            })
            setMicrophoneStream(stream)
            setRecording(null)
            onWordScores([])
            onStatusChange("recording")
        } catch (error) {
            stream?.getTracks().forEach((track) => track.stop())
            setMicrophoneStream(null)
            onStatusChange("idle")
            setNotice({ message: "Could not start recording. Check your microphone permissions." })
            console.error("Could not start recording:", error)
        }
    }

    function handleStopRecording() {
        recorderRef.current?.stop()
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
            assessmentRef.current?.abort()
            recorderRef.current?.discard()
            recorderRef.current = null
        }
    }, [])

    async function analyseRecording(audio: Blob) {
        if (assessmentRef.current) return

        const controller = new AbortController()
        assessmentRef.current = controller
        onStatusChange("analysing")
        setNotice(undefined)
        try {
            const result = await requestAssessment(audio, passage, controller.signal)
            if (controller.signal.aborted) return
            onWordScores(result.assessment?.words ?? [], audio)
            setNotice({ message: result.message, canRetry: result.canRetry })
        } catch {
            if (!controller.signal.aborted) {
                setNotice({ message: "We couldn’t assess this recording.", canRetry: true })
            }
        } finally {
            assessmentRef.current = null
            if (!controller.signal.aborted) onStatusChange("idle")
        }
    }

    return (
        <section className="recorder-section">
            {!uploadsEnabled && (
                <p>Early preview: record and listen back in your browser. Uploads and AI feedback are coming next.</p>
            )}
            {audioBlob && audioUrl && (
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
                {isAnalysing ? <AnalysisIndicator /> : notice?.message}
            </div>
            {audioBlob && notice?.canRetry && (
                <button type="button" className="retry-assessment" disabled={status !== "idle"}
                    onClick={() => analyseRecording(audioBlob)}>
                    Retry assessment
                </button>
            )}
            <div className={`recorder-actions${audioBlob ? " has-recording" : ""}`}>
                {!audioBlob && children}
                {!audioBlob && (
                    <div className="idle-waveform">
                        {isRecording && <RecordingTimer />}
                        <IdleWaveform stream={isRecording ? microphoneStream : null} />
                    </div>
                )}
                <button
                    type="button"
                    onClick={isRecording ? handleStopRecording : handleStartRecording}
                    disabled={status === "starting" || isAnalysing}
                    className={isRecording ? "stop-recording" : "start-recording"}
                    aria-label={isRecording ? "Stop recording" : undefined}
                >
                    {isRecording ? (
                        <svg width="22" height="22" viewBox="0 0 22 22" fill="currentColor" aria-hidden="true">
                            <rect width="22" height="22" rx="3" />
                        </svg>
                    ) : (
                        <svg
                            width="24"
                            height="24"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            aria-hidden="true"
                        >
                            <rect x="9" y="2" width="6" height="13" rx="3" />
                            <path d="M5 10v2a7 7 0 0 0 14 0v-2" />
                            <path d="M12 19v3M8 22h8" />
                        </svg>
                    )}
                    {!isRecording && (audioBlob ? "Record again" : "Start recording")}
                </button>
                {audioBlob && children}
            </div>
            {uploadsEnabled && !audioBlob && (
                <p className="assessment-note">When you stop, your recording is sent for feedback.</p>
            )}
        </section>
    )
}

import { useEffect, useRef, useState, type ReactNode } from "react"
import "./PracticePage.css"
import IdleWaveform from "./IdleWaveform"
import Waveform from "./Waveform"
import type { WordTiming } from "./wordAudio"

const uploadsEnabled = import.meta.env.DEV || import.meta.env.VITE_ENABLE_UPLOAD === "true"

export type RecorderStatus = "idle" | "starting" | "recording" | "uploading"
export type WordScore = WordTiming & {
    word: string
    accuracy: number
    errorType: string
    phonemes: { phoneme: string; accuracy: number }[]
}

type Recording = { audio: Blob; passage: string }
type PassageRecorderProps = {
    passage: string
    hasAssessment: boolean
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
            {formatTime(elapsedSeconds)}
        </span>
    )
}

export default function PassageRecorder({ passage, hasAssessment, status, selectAudio, onStatusChange, onWordScores, children }: PassageRecorderProps) {
    const recorderRef = useRef<MediaRecorder | null>(null)
    const audioRef = useRef<HTMLAudioElement>(null)
    const [audioUrl, setAudioUrl] = useState("")
    const [recording, setRecording] = useState<Recording | null>(null)
    const [microphoneStream, setMicrophoneStream] = useState<MediaStream | null>(null)
    const [message, setMessage] = useState("")
    const [isPlaying, setIsPlaying] = useState(false)
    const [currentTime, setCurrentTime] = useState(0)
    const [duration, setDuration] = useState(0)

    const isRecording = status === "recording"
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
        setMessage("")
        let stream: MediaStream | null = null

        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true })
            const recorder = new MediaRecorder(stream)
            recorder.addEventListener("dataavailable", (event) => {
                if (recorderRef.current === recorder && event.data.size > 0) {
                    setAudioUrl(URL.createObjectURL(event.data))
                    setRecording({ audio: event.data, passage })
                }
            })
            recorder.addEventListener("stop", () => {
                recorder.stream.getTracks().forEach((track) => track.stop())
                recorderRef.current = null
                setMicrophoneStream(null)
                onStatusChange("idle")
            })

            recorder.start()
            recorderRef.current = recorder
            setMicrophoneStream(stream)
            setAudioUrl("")
            setRecording(null)
            onWordScores([])
            onStatusChange("recording")
        } catch (error) {
            stream?.getTracks().forEach((track) => track.stop())
            setMicrophoneStream(null)
            onStatusChange("idle")
            setMessage("Could not start recording. Check your microphone permissions.")
            console.error("Could not start recording:", error)
        }
    }

    function handleStopRecording() {
        const recorder = recorderRef.current

        if (recorder && recorder.state !== "inactive") {
            recorder.stop()
        }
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
            recorderRef.current?.stream.getTracks().forEach((track) => track.stop())
            recorderRef.current = null
        }
    }, [])

    async function handleUpload() {
        if (!uploadsEnabled || !audioBlob || status !== "idle") return

        onStatusChange("uploading")
        setMessage("")

        try {
            const tokenResponse = await fetch("/antiforgery-token")
            if (!tokenResponse.ok) {
                throw new Error("Could not get upload token")
            }
            const { token } = await tokenResponse.json()

            const formData = new FormData()
            formData.append("audio", audioBlob, "recording")
            formData.append("passage", passage)

            const response = await fetch("/recordings", {
                method: "POST",
                headers: { RequestVerificationToken: token },
                body: formData
            })

            if (!response.ok) {
                throw new Error(`Upload failed (HTTP ${response.status})`)
            }
            const result = await response.json()
            onWordScores(result.assessment?.words ?? [], audioBlob)
            setMessage(result.message)
        } catch (error) {
            setMessage("Upload failed. Please try again.")
            console.error("Error uploading recording:", error)
        } finally {
            onStatusChange("idle")
        }
    }

    return (
        <section className="recorder-section">
            {!uploadsEnabled && (
                <p>Early preview: record and listen back in your browser. Uploads and AI feedback are coming next.</p>
            )}
            {audioBlob && audioUrl && (
                <>
                    {uploadsEnabled && !hasAssessment && (
                        <button type="button" className="upload-recording" onClick={handleUpload} disabled={status !== "idle"}>
                            {status === "uploading" ? "Uploading…" : "Upload for feedback"}
                        </button>
                    )}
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
            <div className={`recorder-actions${audioBlob ? " has-recording" : ""}`}>
                {!audioBlob && children}
                {!audioBlob && (
                    <div className="idle-waveform">
                        <IdleWaveform stream={isRecording ? microphoneStream : null} />
                        {isRecording && <RecordingTimer />}
                    </div>
                )}
                <button
                    type="button"
                    onClick={isRecording ? handleStopRecording : handleStartRecording}
                    disabled={status === "starting" || status === "uploading"}
                    className={isRecording ? "stop-recording" : "start-recording"}
                >
                    {!isRecording && (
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
                    {isRecording ? "Stop recording" : audioBlob ? "Record again" : "Start recording"}
                </button>
                {audioBlob && children}
            </div>
            <p role="status">{message}</p>
        </section>
    )
}

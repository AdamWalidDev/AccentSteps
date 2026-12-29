import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { microphoneBarHeights, startMicrophoneWaveform } from "./microphoneWaveform"
import { animateRetake, type RetakeOrigin } from "./retake"
import { maxRecordingSeconds } from "./recording"
import type { RecorderStatus } from "./PassageRecorder"
import "./RecorderControl.css"

type ControlProps = {
    retake: RetakeOrigin | null
    status: RecorderStatus
    stream: MediaStream | null
    onStart: () => void
    onStop: () => void
}

export function MicrophoneIcon() {
    return (
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
            <rect x="9" y="2" width="6" height="13" rx="3" />
            <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8" />
        </svg>
    )
}

function clock(seconds: number) {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}

function RecordingTimer({ running }: { running: boolean }) {
    const [seconds, setSeconds] = useState(0)

    useEffect(() => {
        if (!running) return
        const start = performance.now()
        const interval = window.setInterval(() => {
            setSeconds(Math.floor((performance.now() - start) / 1000))
        }, 250)
        return () => window.clearInterval(interval)
    }, [running])

    return (
        <span className="recording-timer" role="timer" aria-hidden={!running}>
            <strong>Recording</strong> {clock(seconds)} / {clock(maxRecordingSeconds)}
        </span>
    )
}

function LiveWaveform({ stream }: { stream: MediaStream | null }) {
    const svg = useRef<SVGSVGElement>(null)

    useEffect(() => {
        if (!stream || !svg.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
        const bars = svg.current.querySelectorAll("rect")
        // Keep the last reading on screen while the waveform contracts into the spinner.
        return startMicrophoneWaveform(stream, heights => {
            bars.forEach((bar, i) => {
                const height = heights[i]
                bar.setAttribute("height", String(height))
                bar.setAttribute("y", String(-height / 2))
            })
        })
    }, [stream])

    return (
        <svg className="live-waveform" ref={svg} viewBox="0 -36 238 72" preserveAspectRatio="none" fill="currentColor">
            {microphoneBarHeights.map((height, i) => (
                <rect key={i} x={i * 6.85} y={-height / 2} width="4.5"
                    height={height} rx="2.25" />
            ))}
        </svg>
    )
}

export default function RecorderControl({ retake, status, stream, onStart, onStop }: ControlProps) {
    const pill = useRef<HTMLButtonElement>(null)
    const starting = status === "starting"
    const recording = status === "recording"
    const analysing = status === "analysing"

    useLayoutEffect(() => {
        if (!retake || !pill.current) return
        pill.current.focus({ preventScroll: true })
        return animateRetake(pill.current, retake)
    }, [retake])

    return (
        <div className="recorder-control" data-state={status} data-retake={retake ? "" : undefined}>
            <div className="recorder-caption">
                {(recording || analysing) && <RecordingTimer running={recording} />}
                <strong className="analysis-caption" role="status">{analysing && "Analyzing…"}</strong>
            </div>
            <button ref={pill} type="button" className="record-pill" onClick={recording ? onStop : onStart}
                disabled={starting || analysing}
                aria-label={starting ? "Starting microphone" : recording ? "Stop recording" : analysing ? "Analyzing recording" : "Start recording"}>
                {!retake && (
                    <span className="pill-start" aria-hidden="true">
                        <MicrophoneIcon />
                        <span>{starting ? "Starting…" : "Start recording"}</span>
                    </span>
                )}
                <span className="pill-recording" aria-hidden="true">
                    <LiveWaveform stream={stream} />
                    <span className="pill-stop">Stop</span>
                </span>
                {analysing && (
                    <svg className="pill-spinner" width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
                        <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="3"
                            strokeLinecap="round" pathLength="100" strokeDasharray="73 100" />
                    </svg>
                )}
            </button>
        </div>
    )
}

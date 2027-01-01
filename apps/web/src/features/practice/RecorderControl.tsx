import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react"
import CoachFox from "./CoachFox"
import { microphoneBarHeights, startMicrophoneWaveform } from "./microphoneWaveform"
import { animateRetake, type RetakeOrigin } from "./retake"
import type { CheckAction } from "./recording"
import type { RecorderStatus } from "./PassageRecorder"
import "./RecorderControl.css"

const checkGuardMs = 345
// Landscape phones can be wider than the desktop breakpoint.
const instantStop = window.matchMedia("(width < 800px), (any-pointer: coarse), (prefers-reduced-motion: reduce)")

type ControlProps = {
    retake: RetakeOrigin | null
    cue?: string
    listeningCard?: ReactNode
    status: RecorderStatus
    stream: MediaStream | null
    onStart: () => void
    onStop: () => void
    preview: ReactNode
    children: ReactNode
    action?: CheckAction
    preparingCheck: boolean
    onCheck: () => void
    onCancel: () => void
    uploadsEnabled: boolean
    maxSeconds: number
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

function RecordingTimer({ cue, maxSeconds }: { cue?: string; maxSeconds: number }) {
    const [seconds, setSeconds] = useState(0)

    useEffect(() => {
        const start = performance.now()
        const interval = window.setInterval(() => {
            setSeconds(Math.floor((performance.now() - start) / 1000))
        }, 250)
        return () => window.clearInterval(interval)
    }, [])

    return (
        <>
            {cue ? <strong id="retake-cue">{cue}</strong> : <strong>I’m listening</strong>}
            <span className="recording-timer" role="timer" aria-label="Recording time">
                {clock(seconds)} / {clock(maxSeconds)}
            </span>
        </>
    )
}

function LiveWaveform({ stream, fox }: { stream: MediaStream | null; fox: RefObject<SVGSVGElement | null> }) {
    const svg = useRef<SVGSVGElement>(null)

    useEffect(() => {
        if (!stream || !svg.current) return
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
        const bars = svg.current.querySelectorAll("rect")
        const coach = fox.current
        let stop: (() => void) | undefined
        let lastLevel = -1

        function draw(heights: readonly number[], level: number) {
            bars.forEach((bar, i) => {
                const height = heights[i]
                bar.setAttribute("height", String(height))
                bar.setAttribute("y", String(-height / 2))
            })
            // Update the SVG directly so audio frames never re-render the practice screen.
            const step = Math.round(level * 24)
            if (step === lastLevel) return
            lastLevel = step
            coach?.style.setProperty("--voice", String(step / 24))
        }

        function updateMotion() {
            stop?.()
            if (reduced.matches) draw(microphoneBarHeights, 0)
            else if (stream) stop = startMicrophoneWaveform(stream, draw)
        }
        updateMotion()
        reduced.addEventListener("change", updateMotion)
        return () => {
            stop?.()
            reduced.removeEventListener("change", updateMotion)
            coach?.style.removeProperty("--voice")
        }
    }, [stream, fox])

    return (
        <svg className="live-waveform" ref={svg} viewBox="0 -36 238 72" preserveAspectRatio="none" fill="currentColor">
            {microphoneBarHeights.map((height, i) => (
                <rect key={i} x={i * 6.85} y={-height / 2} width="4.5"
                    height={height} rx="2.25" />
            ))}
        </svg>
    )
}

export default function RecorderControl({
    retake, cue, listeningCard, status, stream, onStart, onStop, onCancel, uploadsEnabled, maxSeconds, preview, action,
    preparingCheck, onCheck, children,
}: ControlProps) {
    const pill = useRef<HTMLButtonElement>(null)
    const fox = useRef<SVGSVGElement>(null)
    const waveOrigin = useRef<DOMRect | undefined>(undefined)
    const caption = useRef<HTMLDivElement>(null)
    const [settling, setSettling] = useState(false)
    const stopTimer = useRef<number | undefined>(undefined)
    const pressedCheck = useRef(false)
    const checkLabel = preview && preparingCheck ? "Preparing check…"
        : action === "recover" ? "Get result" : action === "retry" ? "Retry check" : "Check pronunciation"
    const checking = action === "recover" ? "Getting your result" : "Checking your take"
    const state = preview ? "preview" : status
    const starting = status === "starting"
    const recording = status === "recording"
    const analysing = status === "analysing"

    useLayoutEffect(() => {
        if (!retake || !pill.current) return
        pill.current.focus({ preventScroll: true })
        return animateRetake(pill.current, retake)
    }, [retake])

    useEffect(() => () => window.clearTimeout(stopTimer.current), [])

    function stop() {
        // Ignore the rest of the Stop gesture. The timer only enables a new press.
        pressedCheck.current = false
        setSettling(true)
        window.clearTimeout(stopTimer.current)
        stopTimer.current = window.setTimeout(() => setSettling(false), checkGuardMs)
        // On touchscreens, render the wave in the player without measuring or crossing the button.
        waveOrigin.current = instantStop.matches ? undefined
            : pill.current?.querySelector(".live-waveform")?.getBoundingClientRect()
        onStop()
    }

    // Only the wave travels. Keep the player and pill in their final positions.
    useLayoutEffect(() => {
        const from = waveOrigin.current
        waveOrigin.current = undefined
        if (!from || state !== "preview") return
        const wave = caption.current?.querySelector(".recording-waveform svg")
        if (!wave) return
        const to = wave.getBoundingClientRect()
        if (!to.width || !to.height) return
        const dx = from.left - to.left
        const dy = from.top + from.height / 2 - to.top - to.height / 2
        const motion = wave.animate([
            { transform: `translate(${dx}px, ${dy}px) scale(${from.width / to.width}, ${from.height / to.height})`, color: "white" },
            { transform: "none", color: "#f34708" },
        ], { duration: 180, easing: "cubic-bezier(.44, 0, .2, 1)" })
        return () => motion.cancel()
    }, [state])

    return (
        <div className="recorder-control" data-state={state} data-retake={retake ? "" : undefined}>
            {listeningCard ?? (
                <div className="recorder-coach">
                    <CoachFox ref={fox} pose={preview ? "resting" : recording ? "listening" : analysing || starting ? "thinking" : "ready"} />
                    <div ref={caption} className="recorder-caption">
                        {preview || (recording ? <RecordingTimer cue={cue} maxSeconds={maxSeconds} /> : (
                            <>
                                <strong role="status">
                                    {analysing ? checking : starting ? "Speak when the timer starts" : "Ready when you are!"}
                                </strong>
                                {analysing || starting ? (
                                    <span className="coach-dots" aria-hidden="true"><i /><i /><i /></span>
                                ) : (
                                    <svg className="idle-waveform" viewBox="0 0 124 40" aria-hidden="true" fill="currentColor">
                                        {[6, 9, 14, 21, 17, 26, 34, 40, 34, 26, 17, 21, 14, 9, 6].map((h, i) => (
                                            <rect key={i} x={i * 8.5} y={(40 - h) / 2} width="5" height={h}
                                                rx="2.5" opacity={0.24 + h / 54} />
                                        ))}
                                    </svg>
                                )}
                            </>
                        ))}
                    </div>
                </div>
            )}
            <button ref={pill} type="button" className="record-pill"
                disabled={starting || status === "stopping" || analysing || (!!preview && (settling || preparingCheck))}
                onPointerDown={event => {
                    // Show contact immediately, even when mobile :active is delayed.
                    if (event.button !== 0 || event.currentTarget.disabled) return
                    pressedCheck.current = !!preview
                    if (!preview) event.currentTarget.dataset.pressed = ""
                }}
                onPointerUp={event => { delete event.currentTarget.dataset.pressed }}
                onPointerLeave={event => { delete event.currentTarget.dataset.pressed }}
                onPointerCancel={event => {
                    delete event.currentTarget.dataset.pressed
                    pressedCheck.current = false
                }}
                onKeyDown={event => {
                    if (event.repeat && event.key === "Enter") event.preventDefault()
                }}
                onClick={event => {
                    if (recording) stop()
                    else if (preview) {
                        // Require a fresh press on Check, or keyboard/assistive activation.
                        const activated = pressedCheck.current || event.detail === 0
                        pressedCheck.current = false
                        if (activated) onCheck()
                    } else onStart()
                }}
                aria-describedby={preview ? "check-cost" : recording && cue ? "retake-cue" : undefined}
                aria-label={preview ? checkLabel : starting ? "Starting microphone"
                    : recording ? "Stop recording" : analysing ? "Analyzing recording" : "Start recording"}>
                {preview || analysing ? (
                    <span className="pill-check" aria-hidden="true">
                        <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                            strokeWidth="2.2" strokeLinecap="round">
                            <path d="M4 10v4m4-8v12m4-16v20m4-16v12m4-8v4" />
                        </svg>
                        {checkLabel}
                    </span>
                ) : starting || recording ? (
                    <span className="pill-recording" aria-hidden="true">
                        <LiveWaveform stream={stream} fox={fox} />
                        <span className="pill-stop">{starting ? "Starting…" : "Stop"}</span>
                    </span>
                ) : (
                    <span className="pill-start" aria-hidden="true">
                        <MicrophoneIcon />
                        <span>Start recording</span>
                    </span>
                )}
                {analysing && (
                    <svg className="pill-spinner" width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
                        <circle cx="18" cy="18" r="15" fill="none" stroke="currentColor" strokeWidth="3"
                            strokeLinecap="round" pathLength="100" strokeDasharray="73 100" />
                    </svg>
                )}
            </button>
            {recording && (
                <button type="button" className="cancel-take" onClick={() => {
                    pill.current?.focus({ preventScroll: true })
                    onCancel()
                }}>
                    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                        <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    </svg>
                    Cancel take{uploadsEnabled && " (won’t use a check)"}
                </button>
            )}
            {children}
        </div>
    )
}

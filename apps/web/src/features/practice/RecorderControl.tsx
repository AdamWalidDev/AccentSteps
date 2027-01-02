import { useLanguage } from "../../language"
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react"
import CoachFox from "./CoachFox"
import { microphoneBarHeights, startMicrophoneWaveform } from "./microphoneWaveform"
import { animateRetake, type RetakeOrigin } from "./retake"
import { instantRecorder, pressFeedback, type useCheckGuard } from "./recorderInteraction"
import type { CheckAction } from "./recording"
import type { RecorderStatus } from "./PassageRecorder"
import "./RecorderControl.css"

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
    check: ReturnType<typeof useCheckGuard>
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

export function RecordingTimer({ maxSeconds }: { maxSeconds: number }) {
    const { t } = useLanguage()
    const [seconds, setSeconds] = useState(0)

    useEffect(() => {
        const start = performance.now()
        const interval = window.setInterval(() => {
            setSeconds(Math.floor((performance.now() - start) / 1000))
        }, 250)
        return () => window.clearInterval(interval)
    }, [])

    return (
        <span className="recording-timer" dir="ltr" role="timer" aria-label={t("Recording time", "وقت التسجيل")}>
            {clock(seconds)} / {clock(maxSeconds)}
        </span>
    )
}

function LiveWaveform({ stream, fox, cancelButton }: {
    stream: MediaStream | null
    fox?: RefObject<SVGSVGElement | null>
    cancelButton: RefObject<HTMLButtonElement | null>
}) {
    const svg = useRef<SVGSVGElement>(null)

    useEffect(() => {
        if (!stream || !svg.current) return
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
        const bars = svg.current.querySelectorAll("rect")
        const coach = fox?.current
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
            else if (stream) {
                // Pause only the meter on contact. An interrupted press leaves the take running.
                stop = startMicrophoneWaveform(stream, draw, () => cancelButton.current?.hasAttribute("data-pressed") ?? false)
            }
        }
        updateMotion()
        reduced.addEventListener("change", updateMotion)
        return () => {
            stop?.()
            reduced.removeEventListener("change", updateMotion)
            coach?.style.removeProperty("--voice")
        }
    }, [stream, fox, cancelButton])

    return (
        <svg className="live-waveform" ref={svg} viewBox="0 -36 238 72" preserveAspectRatio="none" fill="currentColor">
            {microphoneBarHeights.map((height, i) => (
                <rect key={i} x={i * 6.85} y={-height / 2} width="4.5"
                    height={height} rx="2.25" />
            ))}
        </svg>
    )
}

type MobileReviewProps = Pick<ControlProps, "cue" | "stream" | "maxSeconds" | "onStop" | "onCancel" | "uploadsEnabled"> & {
    takeNumber: number
}

// Keep the same two rows and fixed action slots as the scored player.
export function MobileRetake({ cue, stream, maxSeconds, onStop, onCancel, uploadsEnabled, takeNumber }: MobileReviewProps) {
    const { t } = useLanguage()
    const stopButton = useRef<HTMLButtonElement>(null)
    const cancelButton = useRef<HTMLButtonElement>(null)

    useLayoutEffect(() => {
        stopButton.current?.focus({ preventScroll: true })
    }, [])

    return (
        <>
            <div className="recording-review">
                <h2 className="live-title">{t("Recording", "جارٍ التسجيل")}</h2>
                <span>{t("Take", "المحاولة")} {takeNumber}</span>
            </div>
            <div className="playback-row live-row" dir="ltr">
                <div className="live-mic"><MicrophoneIcon /></div>
                <div className="recording-waveform" aria-hidden="true">
                    <LiveWaveform stream={stream} cancelButton={cancelButton} />
                </div>
                <RecordingTimer maxSeconds={maxSeconds} />
            </div>
            <div className="recorder-actions has-recording">
                <button type="button" ref={stopButton} className="start-recording stop-retake" {...pressFeedback}
                    onClick={onStop} aria-label={t("Stop recording", "أوقف التسجيل")} aria-description={cue}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                        <rect x="4" y="4" width="16" height="16" rx="3" />
                    </svg>
                    {t("Stop", "إيقاف")}
                </button>
                <button type="button" ref={cancelButton} className="cancel-take" {...pressFeedback}
                    onClick={onCancel} aria-label={uploadsEnabled ? t("Cancel take (won’t use a check)", "إلغاء التسجيل (لن يُخصم تقييم)") : undefined}>
                    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                        <path d="M4 4l10 10M14 4 4 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                    {t("Cancel take", "إلغاء التسجيل")}
                </button>
            </div>
        </>
    )
}

export default function RecorderControl({
    retake, cue, listeningCard, status, stream, onStart, onStop, onCancel, uploadsEnabled, maxSeconds, preview, action,
    preparingCheck, check, children,
}: ControlProps) {
    const { t } = useLanguage()
    const pill = useRef<HTMLButtonElement>(null)
    const cancelButton = useRef<HTMLButtonElement>(null)
    const fox = useRef<SVGSVGElement>(null)
    const waveOrigin = useRef<DOMRect | undefined>(undefined)
    const caption = useRef<HTMLDivElement>(null)
    const checkLabel = preview && preparingCheck ? t("Preparing check…", "جارٍ تجهيز التقييم…")
        : action === "recover" ? t("Get result", "عرض النتيجة") : action === "retry" ? t("Retry check", "أعِد التقييم") : t("Check pronunciation", "قيّم نطقي")
    const checking = action === "recover" ? t("Getting your result", "جارٍ استرجاع النتيجة") : t("Checking your take", "جارٍ تقييم نطقك")
    const state = preview ? "preview" : status
    const starting = status === "starting"
    const recording = status === "recording"
    const analysing = status === "analysing"

    useLayoutEffect(() => {
        if (!retake || !pill.current) return
        pill.current.focus({ preventScroll: true })
        return animateRetake(pill.current, retake)
    }, [retake])

    function stop() {
        // On touchscreens, render the wave in the player without measuring or crossing the button.
        waveOrigin.current = instantRecorder.matches ? undefined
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
        <div className="recorder-control" data-state={state} data-retake={retake?.button ? "" : undefined}>
            {listeningCard ?? (
                <div className="recorder-coach">
                    <CoachFox ref={fox} pose={preview ? "resting" : recording ? "listening" : analysing || starting ? "thinking" : "ready"} />
                    <div ref={caption} className="recorder-caption">
                        {preview || (recording ? (
                            <>
                                {cue ? <strong id="retake-cue">{cue}</strong> : <strong>{t("I’m listening", "أستمع إليك")}</strong>}
                                <RecordingTimer maxSeconds={maxSeconds} />
                            </>
                        ) : (
                            <>
                                <strong role="status">
                                    {analysing ? checking : starting ? t("Speak when the timer starts", "تكلّم عندما يبدأ المؤقّت") : t("Ready when you are!", "ابدأ عندما تكون جاهزًا!")}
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
                disabled={starting || status === "stopping" || analysing || (!!preview && (check.settling || preparingCheck))}
                {...(preview ? check.handlers : { ...pressFeedback, onClick: recording ? stop : onStart })}
                onKeyDown={event => {
                    if (event.repeat && event.key === "Enter") event.preventDefault()
                }}
                aria-describedby={preview ? "check-cost" : recording && cue ? "retake-cue" : undefined}
                aria-label={preview ? checkLabel : starting ? t("Starting microphone", "جارٍ تشغيل الميكروفون")
                    : recording ? t("Stop recording", "أوقف التسجيل") : analysing ? t("Analyzing recording", "جارٍ تحليل التسجيل") : t("Start recording", "ابدأ التسجيل")}>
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
                        <LiveWaveform stream={stream} fox={fox} cancelButton={cancelButton} />
                        <span className="pill-stop">{starting ? t("Starting…", "نبدأ…") : t("Stop", "إيقاف")}</span>
                    </span>
                ) : (
                    <span className="pill-start" aria-hidden="true">
                        <MicrophoneIcon />
                        <span>{t("Start recording", "ابدأ التسجيل")}</span>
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
                <button ref={cancelButton} type="button" className="cancel-take" {...pressFeedback} onClick={() => {
                    pill.current?.focus({ preventScroll: true })
                    onCancel()
                }}>
                    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                        <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    </svg>
                    {uploadsEnabled ? t("Cancel take (won’t use a check)", "إلغاء التسجيل (لن يُخصم تقييم)") : t("Cancel take", "إلغاء التسجيل")}
                </button>
            )}
            {children}
        </div>
    )
}

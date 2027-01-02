import { useLanguage } from "../../language"
import { useContext, useMemo, useRef, useState } from "react"
import ExampleSpeed, { type ExampleSpeedProps } from "./ExampleSpeed"
import { PracticeActivity } from "./practiceActivity"
import { usePlaybackRate } from "./usePlaybackRate"
import { WaveformGraphic } from "./Waveform"
import { waveformBars } from "./waveformBars"

type ExampleAudioProps = ExampleSpeedProps & {
    src: string
    decoded?: AudioBuffer | null
    onPlaying?: (element: HTMLAudioElement) => void
    expanded: boolean
    disabled: boolean
    selectAudio: (audio: HTMLAudioElement) => void
}

function clock(seconds: number) {
    return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`
}

export default function ExampleAudio({ src, decoded, onPlaying, expanded, disabled, selectAudio, slow, onSlowChange }: ExampleAudioProps) {
    const { t } = useLanguage()
    const count = useContext(PracticeActivity)
    const countedPlay = useRef(false)
    const audioRef = useRef<HTMLAudioElement>(null)
    usePlaybackRate(audioRef, slow)
    const [playing, setPlaying] = useState(false)
    const [failed, setFailed] = useState(false)
    const [elapsed, setElapsed] = useState(0)
    const [mediaDuration, setMediaDuration] = useState(0)
    const bars = useMemo(() => decoded ? waveformBars(decoded.getChannelData(0), 60) : [], [decoded])
    const duration = mediaDuration || decoded?.duration || 0

    async function toggleExample() {
        const audio = audioRef.current
        if (!audio || disabled) return

        if (!audio.paused) {
            audio.pause()
            return
        }

        selectAudio(audio)
        setFailed(false)
        if (audio.error) audio.load()

        try {
            await audio.play()
            if (!countedPlay.current) void count?.("example")
            countedPlay.current = true
        } catch (error) {
            // Switching to recording or another clip can interrupt a pending play().
            if (error instanceof DOMException && error.name === "AbortError") return
            setFailed(true)
        }
    }

    return (
        <div className={expanded ? "example-controls expanded" : "example-controls"}>
            {expanded && <h3>{t("Listen to example", "استمع للمثال")}</h3>}
            <button type="button" className="listen-example" data-playing={playing} onClick={toggleExample}
                disabled={disabled} aria-label={playing ? t("Pause example", "إيقاف المثال مؤقتًا") : t("Listen to example", "استمع للمثال")}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {playing ? (
                        <path d="M8 5v14M16 5v14" strokeWidth="4" />
                    ) : expanded ? (
                        <path d="M7 4L20 12L7 20Z" fill="currentColor" stroke="none" />
                    ) : (
                        <path d="M11 4 5 9H2v6h3l6 5z M15 9a4 4 0 0 1 0 6 M18 5a9 9 0 0 1 0 14" />
                    )}
                </svg>
                {!expanded && (playing ? t("Pause", "إيقاف مؤقت") : t("Example", "استمع للمثال"))}
            </button>
            <ExampleSpeed slow={slow} onSlowChange={onSlowChange} disabled={disabled} />
            {expanded && (
                <>
                    <div className="recording-waveform" dir="ltr">
                        <WaveformGraphic bars={bars} progress={duration ? elapsed / duration : 0} color="#184a7b" />
                        <input type="range" min="0" max={duration} value={elapsed} step="0.1"
                            aria-label={t("Seek in the example", "التنقّل في المثال")}
                            aria-valuetext={t(`${clock(elapsed)} of ${clock(duration)}`, `${clock(elapsed)} من ${clock(duration)}`)}
                            disabled={disabled || !duration}
                            onChange={event => {
                                const time = event.currentTarget.valueAsNumber
                                if (audioRef.current) audioRef.current.currentTime = time
                                setElapsed(time)
                            }} />
                    </div>
                    <span className="example-time" dir="ltr">{clock(elapsed)} / {duration ? clock(duration) : "--:--"}</span>
                </>
            )}
            <audio
                ref={audioRef}
                src={src}
                preload="none"
                onTimeUpdate={expanded ? event => setElapsed(event.currentTarget.currentTime) : undefined}
                onDurationChange={expanded ? event => {
                    if (Number.isFinite(event.currentTarget.duration)) setMediaDuration(event.currentTarget.duration)
                } : undefined}
                onPlay={() => setPlaying(true)}
                onPlaying={event => onPlaying?.(event.currentTarget)}
                onPause={() => setPlaying(false)}
                onEnded={() => {
                    countedPlay.current = false
                    setPlaying(false)
                }}
                onError={() => {
                    setPlaying(false)
                    setFailed(true)
                }}
            />
            {failed && <p className="example-error" role="status">{t("Couldn’t play the example. Try again.", "تعذّر تشغيل المثال. حاول مجددًا.")}</p>}
        </div>
    )
}

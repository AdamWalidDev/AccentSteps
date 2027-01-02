import { useLanguage } from "../../language"
import { useEffect, useRef, useState, type ReactNode } from "react"
import Waveform from "./Waveform"

type PlaybackProps = {
    take: { audio: Blob; url: string } | null
    selectAudio: (audio: HTMLAudioElement | null) => void
    disabled: boolean
    compact?: boolean
    children?: ReactNode
}

function formatTime(seconds: number, showTenths: boolean): string {
    if (!Number.isFinite(seconds)) return "--:--"
    if (showTenths) return `0:${seconds.toFixed(1).padStart(4, "0")}`

    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = Math.floor(seconds % 60)
    return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`
}

export default function RecordingPlayback({ take, selectAudio, disabled, compact, children }: PlaybackProps) {
    const { t } = useLanguage()
    const audioRef = useRef<HTMLAudioElement>(null)
    const [isPlaying, setIsPlaying] = useState(false)
    const [currentTime, setCurrentTime] = useState(0)
    const [duration, setDuration] = useState(0)

    const progress = duration > 0 ? currentTime / duration : 0
    const showTenths = duration > 0 && duration < 1
    const elapsedLabel = formatTime(currentTime, showTenths)
    const durationLabel = duration > 0 ? formatTime(duration, showTenths) : "--:--"

    // A balance refresh can move the same take between compact and full playback.
    useEffect(() => {
        const audio = audioRef.current
        return () => audio?.pause()
    }, [])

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

    return (
        <>
            {compact ? (
                <div className="preview-title">
                    <h2>{t("Your recording", "تسجيلك")}</h2>
                    <span dir="ltr">{isPlaying || currentTime > 0 ? elapsedLabel : durationLabel}</span>
                </div>
            ) : children}
            <div className={compact ? "preview-player" : "playback-row"} dir="ltr" aria-busy={!take}>
                <button
                    type="button"
                    className="play-pause"
                    onClick={handlePlayPause}
                    disabled={disabled || !take}
                    aria-label={isPlaying ? t("Pause recording", "إيقاف التسجيل مؤقتًا") : t("Play recording", "تشغيل التسجيل")}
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
                    <Waveform audioBlob={take?.audio} progress={progress} onDuration={setDuration} compact={compact} />
                    <input type="range" min="0" max={duration} step="0.1" value={currentTime}
                        disabled={duration <= 0 || disabled}
                        aria-label={t("Seek in your recording", "التنقّل في تسجيلك")} title={t("Tap to jump", "اضغط للانتقال")}
                        aria-valuetext={t(`${elapsedLabel} of ${durationLabel}`, `${elapsedLabel} من ${durationLabel}`)}
                        onChange={event => {
                            const time = event.currentTarget.valueAsNumber
                            if (audioRef.current) audioRef.current.currentTime = time
                            setCurrentTime(time)
                        }} />
                </div>
                {!compact && <span>{elapsedLabel} / {durationLabel}</span>}
            </div>
            <audio
                onTimeUpdate={(event) => setCurrentTime(event.currentTarget?.currentTime)}
                onDurationChange={event => {
                    const seconds = event.currentTarget.duration
                    if (Number.isFinite(seconds)) setDuration(seconds)
                }}
                ref={audioRef}
                src={take?.url}
                onLoadStart={() => setIsPlaying(false)}
                onPlay={() => setIsPlaying(true)}
                data-playing={isPlaying}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                onError={() => setIsPlaying(false)}
            />
        </>
    )
}

import { useRef, useState } from "react"
import ExampleSpeed, { type ExampleSpeedProps } from "./ExampleSpeed"
import { usePlaybackRate } from "./usePlaybackRate"

type ExampleAudioProps = ExampleSpeedProps & {
    src: string
    disabled: boolean
    selectAudio: (audio: HTMLAudioElement) => void
}

export default function ExampleAudio({ src, disabled, selectAudio, slow, onSlowChange }: ExampleAudioProps) {
    const audioRef = useRef<HTMLAudioElement>(null)
    usePlaybackRate(audioRef, slow)
    const [playing, setPlaying] = useState(false)
    const [failed, setFailed] = useState(false)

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
        } catch (error) {
            // Switching to recording or another clip can interrupt a pending play().
            if (error instanceof DOMException && error.name === "AbortError") return
            setFailed(true)
        }
    }

    return (
        <div className="example-controls">
            <button type="button" className="listen-example" data-playing={playing} onClick={toggleExample}
                disabled={disabled} aria-label={playing ? "Pause example" : "Listen to example"}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    {playing ? (
                        <path d="M8 5v14M16 5v14" strokeWidth="4" />
                    ) : (
                        <path d="M11 4 5 9H2v6h3l6 5z M15 9a4 4 0 0 1 0 6 M18 5a9 9 0 0 1 0 14" />
                    )}
                </svg>
                {playing ? "Pause" : "Example"}
            </button>
            <ExampleSpeed slow={slow} onSlowChange={onSlowChange} disabled={disabled} />
            <audio
                ref={audioRef}
                src={src}
                preload="none"
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)}
                onError={() => {
                    setPlaying(false)
                    setFailed(true)
                }}
            />
            {failed && <p className="example-error" role="status">Couldn’t play the example. Try again.</p>}
        </div>
    )
}

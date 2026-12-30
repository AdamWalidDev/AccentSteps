import { useEffect, useId, useMemo, useRef, useState } from "react"
import ExampleSpeed, { type ExampleSpeedProps } from "./ExampleSpeed"
import { usePlaybackRate } from "./usePlaybackRate"
import { decodeAudio, wordSamples, wordWav, type WordTiming } from "./wordAudio"
import { waveformBars } from "./waveformBars"

type PlayerProps = {
    word: string
    disabled: boolean
    selectAudio: (player: HTMLAudioElement) => void
}

type WordComparisonProps = PlayerProps & ExampleSpeedProps & {
    wordIndex: number
    take: Blob
    takeTiming: WordTiming
    example: string
    exampleTiming: WordTiming | null
}

type WordPlayerProps = PlayerProps & {
    audio: AudioBuffer | null | undefined
    timing: WordTiming | null
    speed?: ExampleSpeedProps
}

// Keep each full recording decoded while the learner moves between words.
function useDecodedAudio(source: Blob | string) {
    const [audio, setAudio] = useState<AudioBuffer | null>()

    useEffect(() => {
        const controller = new AbortController()
        const { signal } = controller
        let context: AudioContext | undefined

        async function prepare() {
            try {
                context = new AudioContext()
                const buffer = await decodeAudio(context, source, signal)
                if (!signal.aborted) setAudio(buffer)
            } catch {
                if (!signal.aborted) setAudio(null)
            } finally {
                void context?.close()
            }
        }

        void prepare()
        return () => controller.abort()
    }, [source])

    return audio
}

function WordPlayer({ word, audio, timing, selectAudio, disabled, speed }: WordPlayerProps) {
    const [failed, setFailed] = useState(false)
    const [playing, setPlaying] = useState(false)
    const player = useRef<HTMLAudioElement>(null)
    usePlaybackRate(player, speed?.slow ?? false)
    const waveId = useId()
    const progress = useRef<SVGUseElement>(null)
    const startMs = timing?.startMs
    const durationMs = timing?.durationMs
    const clip = useMemo(() => {
        if (startMs == null || durationMs == null) return null
        if (!audio) return audio // undefined while loading, null if decoding failed
        const samples = wordSamples(audio.getChannelData(0), audio.sampleRate, { startMs, durationMs })
        if (!samples) return null
        return { wav: wordWav(samples, audio.sampleRate), bars: waveformBars(samples, 30) }
    }, [audio, startMs, durationMs])

    useEffect(() => {
        const element = player.current
        if (!element || !clip) return
        const url = URL.createObjectURL(clip.wav)
        element.src = url
        return () => {
            element.pause()
            URL.revokeObjectURL(url)
        }
    }, [clip])

    useEffect(() => {
        const element = player.current
        const wave = progress.current
        if (!playing || !element || !wave || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
        let frame: number
        const draw = () => {
            const position = element.duration > 0 ? element.currentTime / element.duration : 0
            wave.style.clipPath = `inset(0 ${100 * (1 - position)}% 0 0)`
            frame = requestAnimationFrame(draw)
        }
        draw()
        return () => {
            cancelAnimationFrame(frame)
            wave.style.clipPath = ""
        }
    }, [playing])

    async function toggleWord() {
        const element = player.current
        if (!element || !clip || disabled || failed) return
        if (!element.paused) {
            element.pause()
            return
        }

        selectAudio(element)
        element.currentTime = 0
        try {
            await element.play()
        } catch (error) {
            if (error instanceof DOMException && error.name === "AbortError") return
            setFailed(true)
        }
    }

    return (
        <div className="word-player">
            <audio ref={player} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
                onEnded={() => setPlaying(false)} onError={() => {
                    setPlaying(false)
                    setFailed(true)
                }} />
            <button type="button" className="play-word" data-playing={playing} onClick={toggleWord}
                disabled={disabled || !clip || failed}
                aria-label={`${playing ? "Stop" : "Play"} ${speed ? "the example" : "your recording"} of “${word}”`}>
                <svg className="word-play-icon" width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
                    <circle cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" strokeWidth="2" />
                    {playing
                        ? <rect x="11" y="11" width="10" height="10" rx="1" fill="currentColor" />
                        : <path d="M12 9.5 23 16 12 22.5Z" fill="currentColor" />}
                </svg>
                {speed ? "Example" : "You"}
                {clip && (
                    <svg className="word-waveform" viewBox="0 0 150 40" preserveAspectRatio="none" aria-hidden="true">
                        <g>
                            <g id={waveId}>
                                {clip.bars.map((height, i) => (
                                    <rect key={i} x={i * 5} y={(40 - height) / 2} width="3" height={height} rx="1.5" />
                                ))}
                            </g>
                        </g>
                        <use ref={progress} href={`#${waveId}`} />
                    </svg>
                )}
            </button>
            {speed && <ExampleSpeed {...speed} disabled={disabled || !clip || failed} />}
            {(clip === null || failed) && (
                <p role="status">{speed ? "Example unavailable." : "Couldn’t isolate your word."}</p>
            )}
        </div>
    )
}

export default function WordComparison({
    wordIndex, take, takeTiming, example, exampleTiming, slow, onSlowChange, ...player
}: WordComparisonProps) {
    const takeAudio = useDecodedAudio(take)
    const exampleAudio = useDecodedAudio(example)

    return (
        <section key={wordIndex} className="word-comparison" aria-label="Compare the word">
            <h3>Compare the word</h3>
            <WordPlayer {...player} audio={takeAudio} timing={takeTiming} />
            <WordPlayer {...player} audio={exampleAudio} timing={exampleTiming} speed={{ slow, onSlowChange }} />
        </section>
    )
}

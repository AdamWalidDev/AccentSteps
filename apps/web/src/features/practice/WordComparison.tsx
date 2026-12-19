import { useEffect, useRef, useState } from "react"
import { decodeWord, type WordTiming } from "./wordAudio"
import { waveformBars } from "./waveformBars"

type PlayerProps = {
    word: string
    disabled: boolean
    selectAudio: (player: Pick<HTMLAudioElement, "pause">) => void
}

type WordComparisonProps = PlayerProps & {
    take: Blob
    takeTiming: WordTiming
    example: string
    exampleTiming: WordTiming | null
}

type WordPlayerProps = PlayerProps & {
    label: "You" | "Example"
    source: Blob | string
    timing: WordTiming | null
}

type Clip = { context: AudioContext; buffer: AudioBuffer; bars: number[] }

function WordPlayer({ label, word, source, timing, selectAudio, disabled }: WordPlayerProps) {
    const [clip, setClip] = useState<Clip>()
    const [failed, setFailed] = useState(false)
    const [playing, setPlaying] = useState(false)
    const current = useRef<AudioBufferSourceNode | null>(null)
    const startMs = timing?.startMs
    const durationMs = timing?.durationMs
    const available = startMs != null && durationMs != null && startMs >= 0 && durationMs > 0

    useEffect(() => {
        if (!available) return
        const controller = new AbortController()
        const { signal } = controller
        let context: AudioContext | undefined

        async function prepare() {
            try {
                context = new AudioContext()
                const buffer = await decodeWord(context, source, { startMs, durationMs }, signal)
                if (!signal.aborted) {
                    setClip({ context, buffer, bars: waveformBars(buffer.getChannelData(0), 30) })
                }
            } catch {
                if (!signal.aborted) setFailed(true)
            }
        }

        void prepare()
        return () => {
            controller.abort()
            current.current?.stop()
            current.current?.disconnect()
            current.current = null
            void context?.close()
        }
    }, [available, source, startMs, durationMs])

    function toggleWord() {
        if (!clip || disabled || failed) return
        if (current.current) {
            current.current.stop()
            return
        }

        const node = clip.context.createBufferSource()
        node.buffer = clip.buffer
        node.connect(clip.context.destination)
        current.current = node
        node.onended = () => {
            node.disconnect()
            if (current.current === node) {
                current.current = null
                setPlaying(false)
            }
        }
        selectAudio({
            pause() {
                if (current.current === node) node.stop()
            },
        })
        setPlaying(true)
        void clip.context.resume().catch(() => {
            if (current.current === node) {
                node.stop()
                setFailed(true)
            }
        })
        node.start()
    }

    return (
        <div className="word-player">
            <button type="button" className="play-word" onClick={toggleWord}
                disabled={disabled || !clip || failed}
                aria-label={`${playing ? "Stop" : "Play"} ${label === "You" ? "your recording" : "the example"} of “${word}”`}>
                <svg className="word-play-icon" width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
                    <circle cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" strokeWidth="2" />
                    {playing
                        ? <rect x="11" y="11" width="10" height="10" rx="1" fill="currentColor" />
                        : <path d="M12 9.5 23 16 12 22.5Z" fill="currentColor" />}
                </svg>
                {label}
                {clip && (
                    <svg className="word-waveform" viewBox="0 0 150 40" preserveAspectRatio="none" aria-hidden="true">
                        {clip.bars.map((height, i) => (
                            <rect key={i} x={i * 5} y={(40 - height) / 2} width="3" height={height} rx="1.5" />
                        ))}
                    </svg>
                )}
            </button>
            {(!available || failed) && (
                <p role="status">{label === "You" ? "Couldn’t isolate your word." : "Example unavailable."}</p>
            )}
        </div>
    )
}

export default function WordComparison({ take, takeTiming, example, exampleTiming, ...player }: WordComparisonProps) {
    return (
        <section className="word-comparison" aria-label="Compare the word">
            <h3>Compare the word</h3>
            <WordPlayer {...player} label="You" source={take} timing={takeTiming} />
            <WordPlayer {...player} label="Example" source={example} timing={exampleTiming} />
        </section>
    )
}

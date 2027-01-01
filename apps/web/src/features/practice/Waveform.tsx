import { useEffect, useState } from "react"
import { microphoneBarHeights } from "./microphoneWaveform"
import { waveformBars } from "./waveformBars"

type WaveformProps = {
    compact?: boolean
    audioBlob?: Blob
    progress: number
    onDuration?: (duration: number) => void
}

export default function Waveform({ audioBlob, progress, onDuration, compact }: WaveformProps) {
    const [bars, setBars] = useState<number[]>([])

    useEffect(() => {
        if (!audioBlob) return
        const audioContext = new AudioContext()
        let active = true

        audioBlob.arrayBuffer()
            .then(buffer => active ? audioContext.decodeAudioData(buffer) : null)
            .then(audio => {
                if (!active || !audio) return

                // Some MediaRecorder blobs report an infinite media duration until playback ends.
                onDuration?.(audio.duration)
                setBars(waveformBars(audio.getChannelData(0), compact ? 35 : 60))
            })
            .catch(error => {
                if (active) console.error("Could not decode audio data", error)
            })

        return () => {
            active = false
            void audioContext.close()
        }
    }, [audioBlob, onDuration, compact])

    const heights = bars.length ? bars : microphoneBarHeights
    return <WaveformGraphic bars={heights} progress={progress} color={compact && !progress ? "currentColor" : undefined} />
}

export function WaveformGraphic({ bars, progress, color = "#c8c8d0" }: {
    bars: number[]
    progress: number
    color?: string
}) {
    return (
        <svg aria-hidden="true" width="100%" height="40" viewBox={`0 0 ${Math.max(1, bars.length) * 10} 40`} preserveAspectRatio="none">
            {bars.map((height, index) => (
                <rect
                    key={index}
                    x={index * 10}
                    y={(40 - height) / 2}
                    width="4"
                    height={height}
                    fill={index < progress * bars.length ? "#f34708" : color}
                    rx={2}
                />
            ))}
        </svg>
    )
}

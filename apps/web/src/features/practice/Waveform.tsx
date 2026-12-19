import { useEffect, useState } from "react"
import { waveformBars } from "./waveformBars"

export default function Waveform({ audioBlob, progress }: { audioBlob: Blob; progress: number }) {
    const [bars, setBars] = useState<number[]>([])

    useEffect(() => {
        const audioContext = new AudioContext()
        let active = true

        audioBlob.arrayBuffer()
            .then(buffer => active ? audioContext.decodeAudioData(buffer) : null)
            .then(audio => {
                if (!active || !audio) return

                setBars(waveformBars(audio.getChannelData(0), 60))
            })
            .catch(error => {
                if (active) console.error("Could not decode audio data", error)
            })

        return () => {
            active = false
            void audioContext.close()
        }
    }, [audioBlob])

    return (
        <svg width="100%" height="40" viewBox="0 0 600 40" preserveAspectRatio="none">
            {bars.map((height, index) => (
                <rect
                    key={index}
                    x={index * 10}
                    y={(40 - height) / 2}
                    width="4"
                    height={height}
                    fill={index < progress * bars.length ? "#f34708" : "#c8c8d0"}
                    rx={2}
                />
            ))}
        </svg>
    )
}

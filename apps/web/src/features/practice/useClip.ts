import { useContext, useEffect, useMemo, useRef, useState } from "react"
import { PracticeActivity } from "./practiceActivity"
import { usePlaybackRate } from "./usePlaybackRate"
import { decodeAudio, wordSamples, wordWav, type WordTiming } from "./wordAudio"
import { waveformBars } from "./waveformBars"

// Keep each recording decoded as the learner moves between highlighted words.
export function useDecodedAudio(source?: Blob | string) {
    const [decoded, setDecoded] = useState<{ source: Blob | string; audio: AudioBuffer | null }>()

    // Closing a card and reopening it must not restart a clip with a second decode.
    const ready = !!decoded?.audio && decoded.source === source
    useEffect(() => {
        if (!source || ready) return
        const controller = new AbortController()
        const { signal } = controller
        async function prepare(input: Blob | string) {
            let context: AudioContext | undefined
            try {
                context = new AudioContext()
                const buffer = await decodeAudio(context, input, signal)
                if (!signal.aborted) setDecoded({ source: input, audio: buffer })
            } catch {
                if (!signal.aborted) setDecoded({ source: input, audio: null })
            } finally {
                void context?.close()
            }
        }

        void prepare(source)
        return () => controller.abort()
    }, [source, ready])

    return decoded && decoded.source === source ? decoded.audio : undefined
}

export function useClip(source: Blob | string | undefined, timing: WordTiming | null) {
    const audio = useDecodedAudio(source)
    const startMs = timing?.startMs
    const durationMs = timing?.durationMs
    return useMemo(() => {
        if (startMs == null || durationMs == null) return null
        if (!audio) return audio // undefined while loading, null if decoding failed
        const samples = wordSamples(audio.getChannelData(0), audio.sampleRate, { startMs, durationMs })
        if (!samples) return null
        return {
            samples, sampleRate: audio.sampleRate, duration: samples.length / audio.sampleRate,
            wav: wordWav(samples, audio.sampleRate), bars: waveformBars(samples, 30),
        }
    }, [audio, startMs, durationMs])
}

export function useClipPlayer(
    wav: Blob | undefined, selectAudio: (audio: HTMLAudioElement) => void,
    action?: "comparison" | "example", slow = false,
) {
    const count = useContext(PracticeActivity)
    const player = useRef<HTMLAudioElement>(null)
    const [playing, setPlaying] = useState(false)
    const [failed, setFailed] = useState(false)
    usePlaybackRate(player, slow)

    useEffect(() => {
        const element = player.current
        if (!element || !wav) return
        const url = URL.createObjectURL(wav)
        element.src = url
        return () => {
            element.pause()
            URL.revokeObjectURL(url)
        }
    }, [wav])

    function fail() {
        setPlaying(false)
        setFailed(true)
    }

    async function toggle() {
        const element = player.current
        if (!element || !wav || failed) return
        if (!element.paused) {
            element.pause()
            return
        }
        selectAudio(element)
        element.currentTime = 0
        try {
            await element.play()
            if (action) void count?.(action)
        } catch (error) {
            if (error instanceof DOMException && error.name === "AbortError") return
            fail()
        }
    }

    return {
        playing, failed, toggle,
        audioProps: {
            ref: player, onPlay: () => setPlaying(true), onPause: () => setPlaying(false),
            onEnded: () => setPlaying(false), onError: fail,
        },
    }
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useDecodedAudio } from "./useClip"
import { usePlaybackRate } from "./usePlaybackRate"
import { wordSamples, wordWav } from "./wordAudio"
import type { ListeningTarget } from "./listening"

type ClipKind = "word" | "phrase"

export function usePracticeAudio(source: string, slow: boolean, prepare: boolean, targets: Map<number, ListeningTarget>) {
    const active = useRef<HTMLAudioElement | null>(null)
    const player = useRef<HTMLAudioElement>(null)
    const decoded = useDecodedAudio(prepare ? source : undefined)
    const [request, setRequest] = useState<{ kind: ClipKind; target: ListeningTarget }>()
    const [failed, setFailed] = useState(false)
    const [speaking, setSpeaking] = useState<number>()
    const [tracking, setTracking] = useState<{ element: HTMLAudioElement; offset: number }>()
    usePlaybackRate(player, slow)

    // Cancelling a pending slice matters just as much as pausing audible playback.
    const selectAudio = useCallback((next: HTMLAudioElement | null) => {
        if (active.current !== next) active.current?.pause()
        active.current = next
        setTracking(undefined)
        setSpeaking(undefined)
        setRequest(undefined)
        setFailed(false)
    }, [])

    function listen(target: ListeningTarget, kind: ClipKind) {
        selectAudio(player.current)
        setRequest({ target, kind })
    }

    const clip = request?.target[request.kind]
    const wav = useMemo(() => {
        if (!clip || !decoded) return
        const samples = wordSamples(decoded.getChannelData(0), decoded.sampleRate, clip)
        return samples && wordWav(samples, decoded.sampleRate)
    }, [decoded, clip])

    useEffect(() => {
        const element = player.current
        if (!element || !wav || !request || active.current !== element) return
        const url = URL.createObjectURL(wav)
        element.src = url
        let cancelled = false
        void element.play().catch(() => {
            if (!cancelled) setFailed(true)
        })
        return () => {
            cancelled = true
            element.pause()
            URL.revokeObjectURL(url)
        }
    }, [wav, request])

    // Native timeupdate events skip short words. Only render on word boundaries.
    useEffect(() => {
        if (!tracking) return
        const { element, offset } = tracking
        let frame: number
        let previous: number | undefined
        function update() {
            const ms = element.currentTime * 1000 + offset
            let current: number | undefined
            for (const [index, { word }] of targets) {
                if (ms >= word.startMs && ms < word.startMs + word.durationMs) {
                    current = index
                    break
                }
            }
            if (previous !== current) setSpeaking(current)
            previous = current
            frame = requestAnimationFrame(update)
        }
        function stop() {
            if (element.paused) setTracking(undefined)
        }
        element.addEventListener("pause", stop)
        update()
        return () => {
            cancelAnimationFrame(frame)
            element.removeEventListener("pause", stop)
        }
    }, [tracking, targets])

    useEffect(() => () => { active.current?.pause() }, [source])

    const unavailable = failed || wav === null || (!!request && decoded === null)
    return {
        decoded, selectAudio, listen,
        playing: !unavailable ? request?.kind : undefined,
        speaking: tracking ? speaking : undefined,
        failed: unavailable,
        trackExample: (element: HTMLAudioElement) => {
            if (active.current === element) setTracking({ element, offset: 0 })
        },
        playerProps: {
            ref: player,
            onPlaying: () => {
                if (player.current && clip && player.current === active.current) {
                    setTracking({ element: player.current, offset: clip.startMs })
                }
            },
            onEnded: () => { if (active.current === player.current && player.current?.ended) selectAudio(null) },
        },
    }
}

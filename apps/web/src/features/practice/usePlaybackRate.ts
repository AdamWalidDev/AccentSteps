import { useEffect, type RefObject } from "react"

export function usePlaybackRate(ref: RefObject<HTMLAudioElement | null>, slow: boolean) {
    useEffect(() => {
        const audio = ref.current
        if (!audio) return
        // New media loads reset playbackRate to defaultPlaybackRate.
        audio.preservesPitch = true
        audio.defaultPlaybackRate = audio.playbackRate = slow ? 0.75 : 1
    }, [ref, slow])
}

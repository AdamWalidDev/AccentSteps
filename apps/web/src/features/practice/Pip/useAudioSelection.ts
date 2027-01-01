import { useRef } from "react"

export function useAudioSelection() {
    const active = useRef<HTMLAudioElement | null>(null)
    return (next: HTMLAudioElement | null) => {
        if (active.current !== next) active.current?.pause()
        active.current = next
    }
}

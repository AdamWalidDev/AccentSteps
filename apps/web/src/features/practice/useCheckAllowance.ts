import { useCallback, useEffect, useRef, useState } from "react"

// null means exempt. An unavailable count must not disable practice or pretend
// we know the balance. The upload endpoint still enforces the limit atomically.
export function useCheckAllowance(enabled: boolean) {
    const [remaining, setRemaining] = useState<number | null>()
    const request = useRef<AbortController | null>(null)

    const refresh = useCallback(async () => {
        request.current?.abort()
        const controller = new AbortController()
        request.current = controller
        const { signal } = controller
        try {
            const response = await fetch("/recordings/usage", { signal, cache: "no-store" })
            if (!response.ok) throw new Error("Usage unavailable")
            const { remaining } = await response.json()
            if (!signal.aborted) setRemaining(remaining === null || Number.isInteger(remaining) ? remaining : undefined)
        } catch {
            if (!signal.aborted) setRemaining(undefined)
        }
    }, [])

    useEffect(() => {
        if (!enabled) return
        let timer: number
        function sync() {
            void refresh()
            const midnight = new Date()
            midnight.setUTCHours(24, 0, 0, 0)
            window.clearTimeout(timer)
            timer = window.setTimeout(sync, midnight.getTime() - Date.now() + 1000)
        }
        sync()
        window.addEventListener("focus", sync)
        return () => {
            window.removeEventListener("focus", sync)
            window.clearTimeout(timer)
            request.current?.abort()
        }
    }, [enabled, refresh])

    function afterCheck(exhausted: boolean) {
        request.current?.abort()
        if (exhausted) {
            setRemaining(0)
        } else {
            setRemaining(undefined)
            void refresh()
        }
    }

    return { remaining, afterCheck }
}

import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react"

// Landscape phones can be wider than the desktop breakpoint.
export const instantRecorder = window.matchMedia("(width < 800px), (any-pointer: coarse), (prefers-reduced-motion: reduce)")

function release(event: PointerEvent<HTMLButtonElement>) {
    delete event.currentTarget.dataset.pressed
}

// Give immediate feedback even when mobile :active is delayed. Only click runs the action.
export const pressFeedback = {
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        if (event.button === 0 && !event.currentTarget.disabled) event.currentTarget.dataset.pressed = ""
    },
    onPointerUp: release,
    onPointerLeave: release,
    onPointerCancel: release,
}

// Ignore a second rapid tap on the action that replaces Stop or Cancel.
export function useCheckGuard(onCheck: () => void) {
    const [released, setReleased] = useState<"stop" | "cancel" | null>(null)
    const timer = useRef<number | undefined>(undefined)
    const pressed = useRef(false)
    useEffect(() => () => window.clearTimeout(timer.current), [])

    return {
        settling: released === "stop",
        cancelled: released === "cancel",
        guardRelease(action: "stop" | "cancel") {
            pressed.current = false
            setReleased(action)
            window.clearTimeout(timer.current)
            timer.current = window.setTimeout(() => setReleased(null), 345)
        },
        handlers: {
            onPointerDown(event: PointerEvent<HTMLButtonElement>) {
                pressed.current = event.button === 0 && !event.currentTarget.disabled
            },
            onPointerCancel() { pressed.current = false },
            onClick(event: MouseEvent<HTMLButtonElement>) {
                const activated = pressed.current || event.detail === 0
                pressed.current = false
                if (activated) onCheck()
            },
        },
    }
}

import type { PointerEvent } from "react"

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

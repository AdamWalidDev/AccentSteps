import type { Scene } from "./lessonScenes"

// Keep the transparent overlay in the same 3:1 coordinates as the illustrations.
const width = 2172
const height = 724

export function animateScene(canvas: HTMLCanvasElement, draw: Scene) {
    const context = canvas.getContext("2d")
    if (!context) return

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)")
    let visible = false
    let frame = 0
    let last: number | undefined
    let seconds = 0

    const tick = (now: number) => {
        frame = requestAnimationFrame(tick)
        // Leave time for the microphone meter, especially on high-refresh phones.
        if (last !== undefined && now - last < 1000 / 30 - 1) return
        if (last !== undefined) seconds += Math.min(now - last, 100) / 1000
        last = now
        context.clearRect(0, 0, width, height)
        draw(context, seconds)
    }

    const sync = () => {
        cancelAnimationFrame(frame)
        last = undefined
        if (reduced.matches || !visible || document.hidden || !canvas.isConnected) {
            context.clearRect(0, 0, width, height)
            return
        }

        const pixels = Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio, 2))
        if (!pixels) return
        if (canvas.width !== pixels) {
            canvas.width = pixels
            canvas.height = Math.round(pixels / 3)
        }
        context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
        context.lineCap = "round"
        frame = requestAnimationFrame(tick)
    }

    const resize = new ResizeObserver(sync)
    const visibility = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting
        sync()
    })
    resize.observe(canvas)
    visibility.observe(canvas)
    document.addEventListener("visibilitychange", sync)
    reduced.addEventListener("change", sync)
    return () => {
        cancelAnimationFrame(frame)
        resize.disconnect()
        visibility.disconnect()
        document.removeEventListener("visibilitychange", sync)
        reduced.removeEventListener("change", sync)
    }
}

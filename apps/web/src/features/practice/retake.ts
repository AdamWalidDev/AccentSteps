export type RetakeOrigin = { button: DOMRect; scrollY: number }

// Run before paint, once the review has been replaced by the recording layout.
export function animateRetake(pill: HTMLButtonElement, origin: RetakeOrigin) {
    const pageStyle = pill.closest("main")?.style
    if (!pageStyle) return

    const from = origin.button
    const to = pill.getBoundingClientRect()
    // Return to the top when possible, but keep Stop reachable on short screens.
    const currentScroll = window.scrollY
    const bottom = to.bottom + currentScroll
    const target = Math.max(0, bottom + 16 - window.innerHeight)
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        window.scrollTo({ top: target, behavior: "instant" })
        return
    }

    // Removing feedback can clamp scrollY immediately. Restore the old scroll
    // range for the duration of the animation, then release the extra space.
    const previousHeight = pageStyle.minHeight
    const scrolling = origin.scrollY !== target || currentScroll !== target
    if (scrolling) pageStyle.minHeight = `${origin.scrollY + window.innerHeight}px`

    // Map the live pill back to the tapped button in viewport coordinates.
    // The page and pill use the same easing so the visible path stays smooth.
    const dx = from.left + from.width / 2 - (to.left + to.width / 2)
    const dy = from.top + from.height / 2 - (to.top + to.height / 2) + origin.scrollY - currentScroll
    const start = performance.now()
    let frame = 0

    const finish = () => {
        cancelAnimationFrame(frame)
        if (scrolling) pageStyle.minHeight = previousHeight
        pill.style.transform = ""
        pill.style.borderRadius = ""
    }

    function draw(now: number) {
        const t = Math.max(0, Math.min(1, (now - start) / 480))
        const remaining = 1 - t * t * (3 - 2 * t)
        if (scrolling) {
            window.scrollTo({ top: target + (origin.scrollY - target) * remaining, behavior: "instant" })
        }
        const sx = 1 + (from.width / to.width - 1) * remaining
        const sy = 1 + (from.height / to.height - 1) * remaining
        pill.style.transform = `translate(${dx * remaining}px, ${dy * remaining}px) scale(${sx}, ${sy})`
        pill.style.borderRadius = `${50 - 40 * remaining}px`
        if (t < 1) frame = requestAnimationFrame(draw)
        else finish()
    }

    draw(start)
    return finish
}

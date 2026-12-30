export type RetakeOrigin = { button: DOMRect; scrollY: number }

// Run before paint, once the review has been replaced by the recording layout.
export function animateRetake(pill: HTMLButtonElement, origin: RetakeOrigin) {
    const pageStyle = pill.closest("main")?.style
    if (!pageStyle) return

    const from = origin.button
    const to = pill.getBoundingClientRect()
    // Return to the passage while keeping Stop and Cancel reachable on short screens.
    const currentScroll = window.scrollY
    const bottom = (pill.parentElement?.getBoundingClientRect().bottom ?? to.bottom) + currentScroll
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
        pill.style.width = ""
        pill.style.height = ""
        pill.style.borderRadius = ""
    }

    function draw(now: number) {
        const t = Math.max(0, Math.min(1, (now - start) / 300))
        const remaining = 1 - t * t * (3 - 2 * t)
        if (scrolling) {
            window.scrollTo({ top: target + (origin.scrollY - target) * remaining, behavior: "instant" })
        }
        // Resize inside the fixed grid row so the Stop label keeps its natural proportions.
        pill.style.width = `${to.width + (from.width - to.width) * remaining}px`
        pill.style.height = `${to.height + (from.height - to.height) * remaining}px`
        pill.style.transform = `translate(${dx * remaining}px, ${dy * remaining}px)`
        pill.style.borderRadius = `${50 - 40 * remaining}px`
        if (t < 1) frame = requestAnimationFrame(draw)
        else finish()
    }

    draw(start)
    return finish
}

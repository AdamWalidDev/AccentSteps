import { useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react"
import type { SoundFocus } from "./Lessons/practiceSession"
import type { RecorderStatus } from "./PassageRecorder"
import { useDesktopLayout } from "./useDesktopLayout"

type Visit = {
    index: number
    practice?: { id: number; target?: SoundFocus }
    menu?: boolean
}

export function usePracticeNavigation() {
    // The browser gets only an opaque stack ID and an index. A new login or
    // guest session cannot replay another learner's visits or listening targets.
    const stack = useId()
    const [visit, setVisit] = useState<Visit>({ index: 0 })
    const entries = useRef([{ visit, scrollY: 0 }])
    const wide = useDesktopLayout()
    const [status, setStatus] = useState<RecorderStatus>("idle")
    const [discardTo, setDiscardTo] = useState<number>()
    const restoring = useRef<number | undefined>(undefined)
    const approved = useRef<number | undefined>(undefined)
    const accountAction = useRef<(() => void) | undefined>(undefined)

    function show(next: Visit) {
        if (!visit.menu) entries.current[visit.index].scrollY = window.scrollY
        setVisit(next)
    }

    function open(practice: Visit["practice"], menu = false) {
        // Selecting a passage in the menu consumes its temporary entry.
        const index = visit.index + (visit.menu ? 0 : 1)
        const next = { index, practice, menu }
        if (visit.menu) history.replaceState({ accentSteps: stack, index }, "")
        else history.pushState({ accentSteps: stack, index }, "")
        entries.current.length = index
        entries.current.push({ visit: next, scrollY: menu ? window.scrollY : 0 })
        show(next)
    }

    function startPractice(id: number, target?: SoundFocus) {
        if (visit.practice?.id !== id) open({ id, target })
        else if (visit.menu) history.back()
    }

    function lessons() {
        if (status === "recording") setDiscardTo(0)
        else if (visit.index > 0) history.go(-visit.index)
    }

    const onPop = useEffectEvent((event: PopStateEvent) => {
        if (event.state?.accentSteps !== stack) return
        const next = entries.current[event.state.index]?.visit
        if (!next) return

        // Forward can revisit a dismissed menu. Respect the same restrictions
        // as its trigger, without reopening it over a live take.
        if (next.menu && (wide || status !== "idle")) {
            history.go(visit.index - next.index)
            return
        }

        // popstate is delivered *after* traversal. Put the browser back on the
        // live take before offering the same discard dialog as the Lessons link.
        if (next === visit) {
            if (status === "recording" && restoring.current !== undefined) setDiscardTo(restoring.current)
            restoring.current = undefined
            return
        }
        if (status !== "idle" && approved.current !== next.index) {
            restoring.current = status === "recording" && discardTo === undefined ? next.index : undefined
            setDiscardTo(undefined)
            history.go(visit.index - next.index)
            return
        }
        approved.current = undefined
        setStatus("idle")
        setDiscardTo(undefined)
        show(next)
        if (next.index === 0 && accountAction.current) {
            const run = accountAction.current
            accountAction.current = undefined
            run()
        }
    })

    useLayoutEffect(() => {
        const previous = history.scrollRestoration
        history.scrollRestoration = "manual"
        history.replaceState({ accentSteps: stack, index: 0 }, "")
        const pop = (event: PopStateEvent) => onPop(event)
        window.addEventListener("popstate", pop)
        return () => {
            window.removeEventListener("popstate", pop)
            history.scrollRestoration = previous
        }
    }, [stack])

    useLayoutEffect(() => {
        window.scrollTo({ top: entries.current[visit.index].scrollY, behavior: "instant" })
    }, [visit])

    useLayoutEffect(() => {
        if (visit.menu && wide) history.back()
    }, [visit, wide])

    return {
        practice: visit.practice,
        // A menu overlays the same mounted recorder. Revisiting a passage starts fresh.
        pageKey: visit.menu ? visit.index - 1 : visit.index,
        status, startPractice, lessons,
        onStatusChange(next: RecorderStatus) {
            setStatus(next)
            setDiscardTo(undefined)
        },
        showRecap() { entries.current[0].scrollY = 0 },
        menu: {
            open: !!visit.menu,
            show: () => open(visit.practice, true),
            close: () => history.back(),
            leave(run: () => void) {
                // Return to the root before signing out or changing guest mode.
                accountAction.current = run
                lessons()
            },
        },
        discard: discardTo === undefined ? undefined : {
            keep: () => setDiscardTo(undefined),
            leave() {
                approved.current = discardTo
                history.go(discardTo - visit.index)
            },
        },
    }
}

export type PracticeNavigation = ReturnType<typeof usePracticeNavigation>

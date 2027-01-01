import { useEffectEvent, useLayoutEffect, useRef, useState } from "react"
import type { SoundFocus } from "./Lessons/practiceSession"
import type { RecorderStatus } from "./PassageRecorder"
import { useDesktopLayout } from "./useDesktopLayout"
import { withoutTrial } from "./trialLink"

type Practice = { id: number; target?: SoundFocus }
type DailyVisit = { date: string; wordId: string }
type Visit = { key: string; daily?: DailyVisit; practice?: Practice; menu?: boolean; pageKey?: string }

// Only this opaque key goes into browser history. Keys must also be distinct
// across reloads, where React component IDs can repeat.
function newVisit(practice?: Practice, overlay?: Visit): Visit {
    const key = crypto.getRandomValues(new Uint32Array(2)).join("-")
    return { key, practice, menu: !!overlay, pageKey: overlay?.pageKey ?? key }
}

export function usePracticeNavigation(initialPassage?: number) {
    const [root] = useState(() => newVisit())
    const [visit, setVisit] = useState(() => initialPassage ? newVisit({ id: initialPassage }) : root)
    const entries = useRef(visit === root ? [{ visit, scrollY: 0 }]
        : [{ visit: root, scrollY: 0 }, { visit, scrollY: 0 }])
    const wide = useDesktopLayout()
    const [status, setStatus] = useState<RecorderStatus>("idle")
    const [discardTo, setDiscardTo] = useState<Visit>()
    const restoring = useRef<Visit | undefined>(undefined)

    function position(page: Visit) {
        return entries.current.findIndex(entry => entry.visit === page)
    }

    function show(next: Visit) {
        const previous = entries.current[position(visit)]
        if (previous && !visit.menu) previous.scrollY = window.scrollY
        setDiscardTo(undefined)
        setStatus("idle")
        setVisit(next)
    }

    function open(practice: Practice | undefined, menu = false, daily?: DailyVisit) {
        // Selecting a passage in the menu consumes its temporary entry.
        const index = position(visit) + (visit.menu ? 0 : 1)
        const next = newVisit(practice, menu ? visit : undefined)
        next.daily = daily
        if (visit.menu) history.replaceState({ accentSteps: next.key }, "")
        else history.pushState({ accentSteps: next.key }, "")

        const list = entries.current
        list.length = index
        list.push({ visit: next, scrollY: menu ? window.scrollY : 0 })
        // A push removes the forward branch. If even the entire browser
        // history is shorter than our list, the oldest visits were evicted.
        // Keep Lessons at the earliest reachable slot and retain its scroll.
        if (list.length > history.length) {
            const { scrollY } = list[0]
            list.splice(0, list.length - history.length)
            list[0] = { visit: { key: list[0].visit.key }, scrollY }
        }
        show(next)
    }

    function startPractice(id: number, target?: SoundFocus) {
        if (visit.practice?.id !== id) open({ id, target })
        else if (visit.menu) history.back()
    }

    function navigate(next: Visit) {
        const delta = position(next) - position(visit)
        // Unmount the recorder immediately on confirmed discard. Neither
        // microphone cleanup nor account actions may depend on popstate.
        show(next)
        if (delta) history.go(delta)
    }

    function lessons() {
        const root = entries.current[0].visit
        if (status === "recording") setDiscardTo(root)
        else navigate(root)
    }

    const onPop = useEffectEvent((event: PopStateEvent) => {
        const key = event.state?.accentSteps
        if (!key) return
        const next = entries.current.find(entry => entry.visit.key === key)?.visit
        if (!next) {
            // A reload or account switch left a physical browser entry without
            // an in-memory visit. Start a fresh list at the actual position.
            const root = newVisit()
            const current = entries.current[position(visit)]
            entries.current = [{ visit: root, scrollY: entries.current[0].scrollY }]
            history.replaceState({ accentSteps: root.key }, "")
            restoring.current = undefined
            if (status === "idle") {
                show(root)
            } else {
                // A multi-step Back can jump past our root during a take.
                history.pushState({ accentSteps: visit.key }, "")
                entries.current.push(current)
                if (status === "recording") setDiscardTo(root)
            }
            return
        }

        if (next === visit) {
            if (status === "recording" && restoring.current) setDiscardTo(restoring.current)
            restoring.current = undefined
            return
        }

        // Forward cannot reopen the menu over an active take or on desktop.
        const undo = position(visit) - position(next)
        if (next.menu && (wide || status !== "idle")) {
            history.go(undo)
            return
        }

        // popstate is delivered after traversal. Put the browser back on the
        // live take before offering the same discard dialog as the Lessons link.
        if (status !== "idle") {
            restoring.current = status === "recording" && !discardTo ? next : undefined
            setDiscardTo(undefined)
            history.go(undo)
            return
        }
        show(next)
    })

    useLayoutEffect(() => {
        const previous = history.scrollRestoration
        history.scrollRestoration = "manual"
        // A shared sample opens directly, with Lessons one step behind it.
        const [home, sample] = entries.current
        if (history.state?.accentSteps !== sample?.visit.key || !sample) {
            // Mobile sign-in returns to this entry via history.go().
            const url = new URL(location.href)
            history.replaceState({ accentSteps: home.visit.key }, "", sample ? withoutTrial(url) : url)
            if (sample) history.pushState({ accentSteps: sample.visit.key }, "", url)
        }
        const pop = (event: PopStateEvent) => onPop(event)
        window.addEventListener("popstate", pop)
        return () => {
            window.removeEventListener("popstate", pop)
            history.scrollRestoration = previous
        }
    }, [])

    useLayoutEffect(() => {
        const entry = entries.current.find(item => item.visit === visit)
        window.scrollTo({ top: entry?.scrollY ?? 0, behavior: "instant" })
    }, [visit])

    useLayoutEffect(() => {
        if (visit.menu && wide) history.back()
    }, [visit, wide])

    return {
        practice: visit.practice,
        daily: visit.daily,
        startDaily: (date: string, wordId: string) => open(undefined, false, { date, wordId }),
        pageKey: visit.pageKey,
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
                lessons()
                run()
            },
        },
        discard: discardTo === undefined ? undefined : {
            keep: () => setDiscardTo(undefined),
            leave: () => navigate(discardTo),
        },
    }
}

export type PracticeNavigation = ReturnType<typeof usePracticeNavigation>

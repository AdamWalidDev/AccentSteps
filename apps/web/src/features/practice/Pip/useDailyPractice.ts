import { useEffect, useRef, useState } from "react"
import { getToken } from "../../auth/auth"
import { passages, type Passage } from "../passage"
import { useLanguage } from "../../../language"
import { isolate } from "../../../locale"

type Recommendation = {
    practiceDate: string
    targetLocale: string
    phoneme: string | null
    explanation: string
    words: {
        wordId: string
        word: string
        kind: "new" | "review"
        passageId: number
        exampleWordIndex: number
        completed: boolean
    }[]
    passage: Pick<Passage, "id" | "title" | "difficulty">
}

// Resolve the server's *occurrence* against the same timed recordings used by Lessons.
// A catalogue mismatch must never play or assess another word.
function resolvePlan(data: Recommendation) {
    const passage = passages.find(p => p.id === data.passage.id)
    if (!passage || data.targetLocale !== "en-US" || !data.practiceDate ||
        typeof data.explanation !== "string" || (data.phoneme !== null && typeof data.phoneme !== "string")) {
        throw new Error("Unsupported practice set")
    }
    const words = data.words.map(item => {
        const source = passages.find(p => p.id === item.passageId)
        const timing = source?.exampleWords[item.exampleWordIndex]
        if (!source || !timing || timing[0] !== item.word || item.word.toLowerCase() !== item.wordId ||
            !["new", "review"].includes(item.kind)) throw new Error("Unknown example")

        const [, startMs, endMs] = timing
        return { ...item, audio: source.audio, timing: { startMs, durationMs: endMs - startMs }, phrases: source.phrases }
    })
    return { ...data, passage, words }
}

export type DailyPlan = ReturnType<typeof resolvePlan>
export type DailyWord = DailyPlan["words"][number]

function offset() {
    return -new Date().getTimezoneOffset()
}

export function useDailyPractice(enabled: boolean, onLessons: boolean, dailyDate?: string) {
    const { t } = useLanguage()
    const [plan, setPlan] = useState<DailyPlan>()
    const atHome = onLessons && (!dailyDate || dailyDate !== plan?.practiceDate)
    const [failed, setFailed] = useState(false)
    const [attempt, setAttempt] = useState(0)
    const [saveIssue, setSaveIssue] = useState<"newDay" | { word: string }>()
    const saveError = !saveIssue ? "" : saveIssue === "newDay"
        ? t("A new day has started. Return home for today’s practice.", "بدأ يوم جديد. عُد إلى الصفحة الرئيسية لتدريب اليوم.")
        : t(`Couldn’t save your progress on “${saveIssue.word}”. You can keep practising.`,
            `تعذّر حفظ تقدّمك في كلمة ${isolate(saveIssue.word)}. يمكنك مواصلة التدريب.`)
    const pending = useRef(new Map<string, AbortController>())

    useEffect(() => {
        const saves = pending.current
        return () => {
            saves.forEach(request => request.abort())
            saves.clear()
        }
    }, [enabled])

    // Keep an active word stable across midnight. Refresh on return, on focus
    // and when the next local practice day begins, even if the offset changes.
    useEffect(() => {
        if (!enabled || !atHome) return
        let request: AbortController | undefined
        let timer: number
        async function refresh() {
            window.clearTimeout(timer)
            const midnight = new Date()
            midnight.setHours(24, 0, 0, 0)
            timer = window.setTimeout(refresh, midnight.getTime() - Date.now() + 1000)
            request?.abort()
            request = new AbortController()
            const { signal } = request
            try {
                const response = await fetch("/recommendations/daily?utcOffsetMinutes=" + offset(), {
                    signal, cache: "no-store",
                })
                if (!response.ok) throw new Error("Practice unavailable")
                const next = resolvePlan(await response.json())
                if (signal.aborted) return
                // A GET begun on Back may finish after a local completion POST.
                // Completions only accumulate within a single frozen set.
                setPlan(current => {
                    if (current?.practiceDate !== next.practiceDate) return next
                    const done = current.words.filter(word => word.completed).map(word => word.wordId)
                    return { ...next, words: next.words.map(word => done.includes(word.wordId)
                        ? { ...word, completed: true } : word) }
                })
                setSaveIssue(undefined)
                setFailed(false)
            } catch {
                if (signal.aborted) return
                setFailed(true)
                setPlan(undefined)
            }
        }
        void refresh()
        window.addEventListener("focus", refresh)
        return () => {
            request?.abort()
            window.clearTimeout(timer)
            window.removeEventListener("focus", refresh)
        }
    }, [enabled, atHome, attempt])

    // A finished local take counts towards today's set only. No audio, score
    // or mastery change is involved. Keep the write alive across word changes.
    async function complete(word: DailyWord) {
        if (!plan || word.completed || pending.current.has(word.wordId)) return
        const { practiceDate } = plan
        const request = new AbortController()
        pending.current.set(word.wordId, request)
        const { signal } = request
        try {
            const response = await fetch("/recommendations/daily/complete", {
                method: "POST", signal,
                headers: { "Content-Type": "application/json", RequestVerificationToken: await getToken(signal) },
                body: JSON.stringify({ practiceDate, wordId: word.wordId, utcOffsetMinutes: offset() }),
            })
            if (signal.aborted) return
            if (response.status === 409) {
                setSaveIssue("newDay")
                return
            }
            if (!response.ok) throw new Error("Could not save practice")
            setPlan(current => current?.practiceDate === practiceDate ? {
                ...current,
                words: current.words.map(item => item.wordId === word.wordId ? { ...item, completed: true } : item),
            } : current)
            setSaveIssue(undefined)
        } catch {
            if (!signal.aborted) setSaveIssue({ word: word.word })
        } finally {
            if (!signal.aborted) pending.current.delete(word.wordId)
        }
    }

    return { plan, failed, complete, saveError, retry: () => setAttempt(n => n + 1) }
}

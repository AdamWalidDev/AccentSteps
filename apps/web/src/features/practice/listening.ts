import { exampleTiming, splitPassage } from "./focusWord.ts"
import type { Passage } from "./passage"

export type ListeningClip = { startMs: number; durationMs: number }
export type ListeningTarget = {
    index: number
    word: ListeningClip
    phrase?: ListeningClip & { first: number; last: number }
}

// Use passage positions throughout. "I" and "the" can occur several times with
// different sounds and durations, even within the same sentence.
export function listeningTargets(passage: Passage, parts: string[]) {
    const targets = new Map<number, ListeningTarget>()
    let index = 0
    for (const phrase of passage.phrases) {
        const group: ListeningTarget[] = []
        const words = splitPassage(phrase).filter((part, i) => i % 2 === 0 && part)
        for (const text of words) {
            const word = exampleTiming(parts, index, passage.exampleWords)
            if (word && text === parts[index] && Number.isFinite(word.startMs) && word.startMs >= 0 &&
                Number.isFinite(word.durationMs) && word.durationMs > 0) {
                const target = { index, word }
                targets.set(index, target)
                group.push(target)
            }
            index += 2 // splitPassage alternates words and separators.
        }

        // Never stitch a phrase across a missing word, overlap or long pause.
        if (group.length !== words.length || group.length < 2) continue
        if (group.some(({ word }, i) => {
            if (!i) return false
            const previous = group[i - 1].word
            const gap = word.startMs - (previous.startMs + previous.durationMs)
            return gap < 0 || gap >= 700
        })) continue

        const first = group[0]
        const last = group[group.length - 1]
        const startMs = first.word.startMs
        const durationMs = last.word.startMs + last.word.durationMs - startMs
        for (const target of group) target.phrase = { first: first.index, last: last.index, startMs, durationMs }
    }
    return targets
}

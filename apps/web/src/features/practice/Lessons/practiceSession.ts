import { exampleTiming, splitPassage } from "../focusWord.ts"
import { passages } from "../passage.ts"

// Keep only catalog words and counts when the practice screen unmounts.
// No recording, assessment, transcript or numeric score belongs in this state.
export type SoundFocus = { word: string; sound: string }
export type PracticeSession = {
    takes: number
    passageIds: number[]
    improved: string[]
    focus?: SoundFocus
}

export function completeTake(previous: PracticeSession | undefined, passageId: number, focus?: SoundFocus): PracticeSession {
    const earlier = previous?.passageIds.filter(id => id !== passageId) ?? []
    return {
        takes: (previous?.takes ?? 0) + 1,
        passageIds: [...earlier, passageId],
        improved: previous?.improved ?? [],
        focus: focus ?? previous?.focus,
    }
}

// Use the same timed, unambiguous gains that turn green in the passage.
export function addImprovements(session: PracticeSession, parts: string[], improved: Set<number>): PracticeSession {
    const words = [...session.improved]
    for (const index of improved) {
        const word = parts[index]
        if (!words.some(previous => previous.toLowerCase() === word.toLowerCase())) words.push(word)
    }
    return { ...session, improved: words }
}

// Reviewed word-initial sounds in the American English examples. Spelling alone
// cannot distinguish “through” from “this”, or “city” from “coffee”.
const examples = new Map<string, string[]>([
    ["θ", ["Thursday", "through", "three", "thirty"]],
    ["ð", ["this", "that"]],
    ["ɹ", ["rainy", "round", "rain"]],
    ["l", ["little", "lights", "landscape"]],
    ["s", ["sun", "city", "sounds"]],
    ["k", ["coffee", "clouds", "cream"]],
    ["f", ["first", "find", "finished"]],
    ["w", ["wet", "worth", "went"]],
    ["t", ["trail", "tests", "top"]],
    ["p", ["People", "please"]],
    ["m", ["morning", "make", "muffin"]],
    ["b", ["broke", "blueberry", "both"]],
    ["d", ["day", "darkness", "Do"]],
    ["h", ["Hi", "have", "helps"]],
])

export function nextStep(session: PracticeSession) {
    const { focus, improved, passageIds } = session
    const lastId = passageIds[passageIds.length - 1]
    const last = passages.find(passage => passage.id === lastId)!
    if (focus) {
        for (const word of examples.get(focus.sound === "r" ? "ɹ" : focus.sound) ?? []) {
            if ([focus.word, ...improved].some(previous => previous.toLowerCase() === word.toLowerCase())) continue
            for (const passage of passages) {
                const parts = splitPassage(passage.text)
                const index = parts.indexOf(word)
                if (index < 0 || parts.lastIndexOf(word) !== index) continue
                const timing = exampleTiming(parts, index, passage.exampleWords)
                if (timing && timing.durationMs > 0) {
                    return { passage, target: { word, sound: focus.sound } }
                }
            }
        }
    }
    return { passage: last, target: undefined }
}

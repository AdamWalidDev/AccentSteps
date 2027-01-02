import { soundName } from "../coachingSound"
import { useLanguage } from "../../../language"

// Only highlight an identifiable spelling. A sound from an assessment may
// occur in words outside the curated examples, or have no simple spelling.
const spellings: Record<string, RegExp> = {
    θ: /th/i, ð: /th/i, ɹ: /r/i, k: /[ck]/i, s: /s|c(?=i)/i,
    ɡ: /g/i, j: /y|(?<=v)i/i, z: /z|s$|s(?=e$|u[l])/i, ʃ: /sh|ss|ti(?=on)/i,
    tʃ: /ch/i, dʒ: /g(?=[ei])/i, ŋ: /ng/i, æ: /a/i, ɛ: /e/i, ɪ: /i/i,
    i: /ee|ea|eo|e$/i, ɑ: /[ao]/i, ɔ: /o/i, ʌ: /[uo]/i, ə: /^a/i,
    ɚ: /er/i, ɝ: /ir|ur|or|ear/i, u: /ough|oo|ou|ew|o$/i, ʊ: /oo|ou/i,
    eɪ: /ai|ay|a(?=ke|pe)/i, aɪ: /igh|i|y/i, oʊ: /ow|o/i, aʊ: /ou/i, ɔɪ: /oi/i,
}

export function FocusWord({ word, sound }: { word: string; sound: string | null }) {
    if (!sound) return word
    const match = Object.hasOwn(spellings, sound) ? word.match(spellings[sound]) : undefined
    const start = match?.index ?? (/^[bdfghklmnprstvwz]$/.test(sound) ? word.toLowerCase().indexOf(sound) : -1)
    if (start < 0) return word
    const end = start + (match?.[0].length ?? 1)
    return <>{word.slice(0, start)}<span className="pip-sound">{word.slice(start, end)}</span>{word.slice(end)}</>
}

export function FocusTitle({ sound }: { sound: string | null }) {
    const { ar, language, t } = useLanguage()
    const name = !ar && sound === "θ" ? "soft “th”" : soundName(sound ?? undefined, language)
    if (!name) return <>{t("Word review", "مراجعة الكلمات")}</>
    if (ar) return <>صوت <em>{name}</em></>
    const [prefix, letters] = name.split(/[“”]/)
    return <>The {prefix}‘<em>{letters}</em>’{!prefix && " sound"}</>
}

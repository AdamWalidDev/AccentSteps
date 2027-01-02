import { isolate, type Language } from "../../locale.ts"
import type { WordScore } from "./PassageRecorder"

// Match the feedback endpoint's first minimum, even while the tip is loading.
function weakestPhoneme(word: WordScore) {
	const sounds = word.phonemes
	if (!sounds?.length || sounds.some(sound => typeof sound?.phoneme !== "string" || !sound.phoneme.trim() ||
		!Number.isFinite(sound.accuracy) || sound.accuracy < 0 || sound.accuracy > 100)) return
	return sounds.reduce((a, b) => a.accuracy <= b.accuracy ? a : b)
}

export function weakestSound(word: WordScore) {
	return weakestPhoneme(word)?.phoneme
}

// The spelling stays in English. A learner may need a qualifier to tell
// similar sounds apart, e.g. the two pronunciations of "th".
const names: Record<string, { letters: string; en?: string; ar?: string }> = {
	"ɹ": { letters: "r" }, "θ": { letters: "th", ar: "المهموس" },
	"ð": { letters: "th", en: "buzzing", ar: "المجهور" },
	"ʃ": { letters: "sh" }, "ʒ": { letters: "zh" }, "tʃ": { letters: "ch" },
	"dʒ": { letters: "j" }, "ŋ": { letters: "ng" }, "j": { letters: "y" }, "ɡ": { letters: "g" },
	"æ": { letters: "a", en: "short", ar: "القصير" },
	"ɛ": { letters: "e", en: "short", ar: "القصير" },
	"ɪ": { letters: "i", en: "short", ar: "القصير" },
	"i": { letters: "ee" }, "ɑ": { letters: "ah" }, "ɔ": { letters: "aw" }, "ʌ": { letters: "uh" },
	"ə": { letters: "uh", en: "soft", ar: "الخفيف" },
	"ɚ": { letters: "er" }, "ɝ": { letters: "er" }, "u": { letters: "oo" },
	"ʊ": { letters: "oo", en: "short", ar: "القصير" },
	"eɪ": { letters: "ay" }, "aɪ": { letters: "i", en: "long", ar: "الطويل" },
	"oʊ": { letters: "o", en: "long", ar: "الطويل" },
	"aʊ": { letters: "ow" }, "ɔɪ": { letters: "oy" },
}

export function soundKey(phoneme?: string) {
	return phoneme?.trim().replaceAll("ː", "").replaceAll("\u0361", "")
}

export function soundName(phoneme?: string, language: Language = "en") {
	const key = soundKey(phoneme)
	if (!key) return
	const name = Object.hasOwn(names, key) ? names[key] : undefined
	const letters = name?.letters ?? (/^[bdfghklmnprstvwz]$/.test(key) ? key : undefined)
	if (!letters) return
	if (language === "ar") {
		const label = isolate(letters.length === 1 ? letters.toUpperCase() : letters)
		return name?.ar ? `${label} ${name.ar}` : label
	}
	return name?.en ? `${name.en} “${letters}”` : `“${letters}”`
}

// A repeated sound can only be located when we know which occurrence
// was selected. In "People", for instance, either P can be the target.
export function arabicWordTarget(word: string, sound: string | undefined, source?: WordScore) {
	const label = `كلمة ${isolate(word)}`
	if (!source || !sound || source.phonemes?.length < 2) return label
	const target = weakestPhoneme(source)
	if (!target || target.phoneme !== sound) return label
	if (target === source.phonemes[0]) return `بداية ${label}`
	if (target === source.phonemes.at(-1)) return `نهاية ${label}`
	return label
}

function soundInWord(word: string, phoneme?: string) {
	const name = soundName(phoneme)
	if (!name) return
	// A sound can have a different spelling, like the opening “s” sound in “city”.
	const letters = name.match(/“(.+?)”/)?.[1]
	const suffix = letters && word.toLowerCase().includes(letters) ? "" : " sound"
	return `the ${name}${suffix} in “${word}”`
}

export function practicePrompt(word: string, phoneme?: string, language: Language = "en", source?: WordScore) {
	if (language === "ar") {
		const name = soundName(phoneme, language)
		return name ? `ركّز على صوت ${name} في ${arabicWordTarget(word, phoneme, source)}` : undefined
	}
	const target = soundInWord(word, phoneme)
	if (target) return `Practise ${target}`
}

export function retakeCue(word: string, phoneme?: string, language: Language = "en") {
	if (language === "ar") return practicePrompt(word, phoneme, language) ?? `ركّز على كلمة ${isolate(word)}`
	const target = soundInWord(word, phoneme) ?? `“${word}”`
	return `Focus on ${target}`
}

export function tipText(text: string, language: Language = "en") {
	// Keep the coach's wording, including ordinary slashes such as "and/or".
	if (language === "ar") {
		return text.replace(/\/([^/\s]+)\/|[a-z]+(?:['’-][a-z]+)*/giu,
			(token, sound) => soundName(sound, language) ?? isolate(token))
	}
	return text.replace(/\/([^/\s]+)\//gu, (notation, sound) => soundName(sound) ?? notation)
}

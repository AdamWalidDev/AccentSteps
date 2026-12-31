import type { WordScore } from "./PassageRecorder"

// Match the feedback endpoint's first minimum, even while the tip is loading.
export function weakestSound(word: WordScore) {
	const sounds = word.phonemes
	if (!sounds?.length || sounds.some(sound => typeof sound?.phoneme !== "string" || !sound.phoneme.trim() ||
		!Number.isFinite(sound.accuracy) || sound.accuracy < 0 || sound.accuracy > 100)) return
	return sounds.reduce((a, b) => a.accuracy <= b.accuracy ? a : b).phoneme
}

// Familiar sound names for the American English lessons. These describe
// what to practise, never what the learner actually said.
const names: Record<string, string> = {
	"ɹ": "“r”", "θ": "“th”", "ð": "buzzing “th”", "ʃ": "“sh”", "ʒ": "“zh”",
	"tʃ": "“ch”", "dʒ": "“j”", "ŋ": "“ng”", "j": "“y”", "ɡ": "“g”",
	"æ": "short “a”", "ɛ": "short “e”", "ɪ": "short “i”", "i": "“ee”",
	"ɑ": "“ah”", "ɔ": "“aw”", "ʌ": "“uh”", "ə": "soft “uh”",
	"ɚ": "“er”", "ɝ": "“er”", "u": "“oo”", "ʊ": "short “oo”",
	"eɪ": "“ay”", "aɪ": "long “i”", "oʊ": "long “o”", "aʊ": "“ow”", "ɔɪ": "“oy”",
}

export function soundName(phoneme?: string) {
	const key = phoneme?.trim().replaceAll("ː", "").replaceAll("\u0361", "")
	if (!key) return
	if (Object.hasOwn(names, key)) return names[key]
	if (/^[bdfghklmnprstvwz]$/.test(key)) return `“${key}”`
}

function soundInWord(word: string, phoneme?: string) {
	const name = soundName(phoneme)
	if (!name) return
	// A sound can have a different spelling, like the opening “s” sound in “city”.
	const letters = name.match(/“(.+?)”/)?.[1]
	const suffix = letters && word.toLowerCase().includes(letters) ? "" : " sound"
	return `the ${name}${suffix} in “${word}”`
}

export function practicePrompt(word: string, phoneme?: string) {
	const target = soundInWord(word, phoneme)
	if (target) return `Practise ${target}`
}

export function retakeCue(word: string, phoneme?: string) {
	const target = soundInWord(word, phoneme) ?? `“${word}”`
	return `Focus on ${target}`
}

export function tipText(text: string) {
	// Keep the coach's wording, including ordinary slashes such as "and/or".
	return text.replace(/\/([^/\s]+)\//gu, (notation, sound) => soundName(sound) ?? notation)
}

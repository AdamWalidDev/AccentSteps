import { soundName, weakestSound } from "./coachingSound.ts"
import type { WordScore } from "./PassageRecorder"

// Listening prompts for the current American English passages. These describe
// what to listen for, without inferring an error from a word score.
const cues: Record<string, string> = {
	it: "Listen for the short vowel in “it”. How long does it last?",
	was: "Listen for a gentle buzz at the end of “was”.",
	a: "Compare how quickly “a” leads into the next word.",
	rainy: "Listen for the long “ay” in the first part of “rainy”.",
	day: "Listen to the way the vowel glides at the end of “day”.",
	the: "Listen for a soft buzz as the “th” in “the” begins.",
	streets: "Listen for the “s” flowing straight into “tr” at the start of “streets”.",
	were: "Listen to how the opening “w” blends into the vowel in “were”.",
	wet: "Listen to how the vowel in “wet” stops before the final “t”.",
	and: "Compare the length of “and” with the words around it.",
	sky: "Listen for the “s” moving straight into the “k” in “sky”.",
	gray: "Listen for the “g” and “r” running together in “gray”.",
	people: "Listen for a longer first syllable and a lighter ending in “people”.",
	hurried: "Listen for a stronger first syllable in “hurried”.",
	to: "Listen to how lightly “to” leads into the next word.",
	find: "Listen for the airflow at the start of “find”.",
	shelter: "Listen for the soft “sh” at the start of “shelter”.",
	from: "Listen for the “f” flowing straight into the “r” in “from”.",
	rain: "Listen for the “ay” sound leading into the final “n” in “rain”.",
	trail: "Listen for the “ay” sound before the final “l” in “trail”.",
	challenging: "Listen for the short “ch” at the start of “challenging”.",
	but: "Compare how much emphasis you give “but” in each take.",
	view: "Listen for the gentle buzz of the “v” at the start of “view”.",
	top: "Listen for the little burst of air as the “t” in “top” begins.",
	worth: "Listen for the air flowing out at the end of “worth”.",
	every: "Listen for the “v” between the opening vowel and the “r” in “every”.",
	step: "Listen for the “s” flowing straight into the “t” in “step”.",
	sun: "Listen for the steady hiss of the “s” in “sun”.",
	broke: "Listen for the “b” blending into the “r” at the start of “broke”.",
	through: "Listen for the soft airflow of “th” before the “r” in “through”.",
	clouds: "Listen for the “ow” sound in the middle of “clouds”.",
	casting: "Listen for the stronger first syllable and lighter “ing” in “casting”.",
	golden: "Listen for the long “oh” sound in the first part of “golden”.",
	glow: "Listen for the “g” moving straight into the “l” in “glow”.",
	over: "Listen for the buzz of the “v” between the two vowels in “over”.",
	landscape: "Listen for the change from “land” to “scape”. Is there a pause?",
	city: "Listen for the soft “s” sound at the start of “city”.",
	lights: "Listen for the short “ts” at the end of “lights”.",
	flickered: "Listen for the “f” blending into the “l” at the start of “flickered”.",
	in: "Listen for the short vowel before the “n” in “in”.",
	darkness: "Compare the stronger “dark” and lighter “ness” in each take.",
	alive: "Listen for the emphasis on the second syllable of “alive”.",
	with: "Listen for the airflow at the end of “with”.",
	sounds: "Listen for the change from a hiss at the start of “sounds” to a buzz at the end.",
	of: "Listen for a soft “v” sound at the end of “of”.",
	traffic: "Listen for the emphasis on the first syllable of “traffic”.",
	hum: "Listen for a gentle vibration as the “m” closes “hum”.",
	life: "Listen for the soft airflow of the “f” at the end of “life”.",
}

export function listeningCue(word: string, original: WordScore, phoneme = weakestSound(original)) {
	// A word can contain several practice targets. Prefer the one the learner worked on.
	if (phoneme === "θ") return `Listen for the soft airflow of “th” in “${word}”. Do you hear a difference?`
	if (phoneme === "ð") return `Listen for the gentle buzz of “th” in “${word}”.`
	const name = soundName(phoneme)
	if (name) {
		const sounds = original.phonemes ?? []
		const index = sounds.findIndex(sound => sound?.phoneme === phoneme)
		const unique = sounds.length > 1 && index >= 0 && index === sounds.findLastIndex(sound => sound?.phoneme === phoneme)
		const place = unique && index === 0 ? "at the start of" : unique && index === sounds.length - 1 ? "at the end of" : "in"
		return `Listen for the ${name} sound ${place} “${word}”. Do you hear a difference?`
	}
	if (phoneme) return `Listen to “${word}” in both takes. What sounds different?`

	const key = word.toLowerCase()
	if (Object.hasOwn(cues, key)) return cues[key]
	const sounds = original.phonemes?.filter(p => Number.isFinite(p?.accuracy) && p.accuracy >= 0 && p.accuracy <= 100)
	if (sounds?.length > 1) {
		const weakest = sounds.reduce((a, b) => a.accuracy <= b.accuracy ? a : b)
		const place = weakest === sounds[0] ? "start" : weakest === sounds.at(-1) ? "end" : "middle"
		return `Listen to the ${place} of “${word}”. How does it sound in each take?`
	}
	return `Listen to the vowel in “${word}”. Compare its length in each take.`
}

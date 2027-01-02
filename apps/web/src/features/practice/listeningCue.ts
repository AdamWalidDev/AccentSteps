import { isolate, type Language } from "../../locale.ts"
import { arabicWordTarget, soundKey, soundName, weakestSound } from "./coachingSound.ts"
import { arabicArticulation, arabicExample } from "./listeningArabic.ts"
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

	good: "Listen for the short vowel in “good”, like the one in “book”.",
	morning: "Listen for the “r” in the first part of “morning”.",
	could: "Compare the vowel in “could” with the one in “good”.",
	i: "Listen to the vowel glide in “I”. How quickly does it change?",
	get: "Listen for the short “e” between the “g” and “t” in “get”.",
	large: "Listen for the opening “l” and the “r” after the vowel in “large”.",
	coffee: "Listen for the stronger first syllable in “coffee”.",
	little: "Listen for the “l” at each end of “little”.",
	cream: "Listen for the “k” flowing straight into the “r” in “cream”.",
	please: "Listen for the “p” and “l” together at the start of “please”.",
	blueberry: "Listen for the “l” in “blue” and the “r” in “berry”.",
	muffin: "Listen for the soft airflow of the “f” in the middle of “muffin”.",
	go: "Listen to how the vowel glides at the end of “go”.",

	hi: "Listen for the light breath at the start of “hi”.",
	need: "Compare how long you hold the “ee” in “need”.",
	make: "Listen for the “ay” sound before the final “k” in “make”.",
	an: "Listen for the “n” linking “an” to “appointment”.",
	appointment: "Listen for the stronger middle syllable in “appointment”.",
	for: "Listen to how quickly the vowel moves into the “r” in “for”.",
	thursday: "Listen for the soft airflow of “th” at the start of “Thursday”.",
	afternoon: "Listen for the emphasis on “noon” in “afternoon”.",
	do: "Compare how quickly “do” flows into “you”.",
	you: "Listen for the “y” sound leading into the vowel in “you”.",
	have: "Listen for a gentle buzz at the end of “have”.",
	anything: "Listen for the soft “th” between “any” and “thing”.",
	around: "Listen for the stronger second syllable in “around”.",
	three: "Listen for the soft airflow of “th” leading straight into “r” in “three”.",
	thirty: "Listen for the “th” flowing into the “er” sound in “thirty”.",
	can: "Compare how lightly you say “can” before “come”.",
	come: "Listen for the hum of the “m” at the end of “come”.",
	earlier: "Listen for the “r” sound before the “l” in “earlier”.",
	if: "Listen for a short vowel followed by soft airflow in “if”.",
	that: "Listen for a gentle buzz at the start of “that”.",
	helps: "Listen for the “p” and “s” together at the end of “helps”.",

	we: "Listen to how the “w” opens into the “ee” sound in “we”.",
	finished: "Listen for the “sh” and “t” sounds together at the end of “finished”.",
	first: "Listen for the “s” and “t” at the end of “first”.",
	round: "Listen for the vowel glide between “r” and “nd” in “round”.",
	tests: "Listen for the last burst of air after the “t” at the end of “tests”.",
	this: "Compare the buzzing “th” at the start of “this” with the soft “s” at the end.",
	results: "Listen for the stronger second syllable in “results”.",
	look: "Listen for the opening “l” and short vowel in “look”.",
	promising: "Listen for the “p” and “r” running together in “promising”.",
	two: "Listen for the “t” leading directly into the “oo” sound in “two”.",
	issues: "Listen for the “sh” sound in the middle of “issues”.",
	still: "Listen for the “s” flowing into the “t” in “still”.",
	attention: "Listen for the stronger middle syllable in “attention”.",
	our: "Listen to how the vowel in “our” leads into the “r” sound.",
	next: "Listen for the “k” and “s” sounds in the second half of “next”.",
	is: "Listen for a light buzz at the end of “is”.",
	fix: "Listen for the “k” and “s” sounds together at the end of “fix”.",
	both: "Listen for the soft airflow of “th” at the end of “both”.",
	before: "Listen for the emphasis on the second syllable of “before”.",
	"friday's": "Listen for the “f” and “r” running together at the start of “Friday’s”.",
	launch: "Listen for the “ch” sound after the “n” at the end of “launch”.",
}

// Before a take there is no learner audio to compare.
export function exampleCue(word: string, language: Language = "en") {
	const key = word.toLowerCase()
	if (language === "ar") return arabicExample(key) ?? "استمع إلى الكلمة وحدها ثم استمع إليها في العبارة."
	if (key === "thursday") return "Listen for the “th” at the start of “Thursday”."
	if (key === "three") return "Listen for the “th” flowing into the “r”."
	if (key === "but") return "Listen to how lightly “but” leads into the next word."
	if (key === "darkness") return "Listen for the stronger first syllable in “darkness”."
	if (key === "can") return "Listen to how lightly “can” leads into “come”."
	if (key === "need") return "Listen for the long “ee” in “need”."
	return Object.hasOwn(cues, key) ? cues[key] : "Listen to the word, then hear it in the phrase."
}

export function listeningCue(word: string, original: WordScore, phoneme = weakestSound(original), language: Language = "en") {
	// A word can contain several practice targets. Prefer the one the learner worked on.
	if (language === "ar") {
		const name = soundName(phoneme, language)
		if (name) {
			const target = arabicWordTarget(word, phoneme, original)
			return `قارن صوت ${name} في ${target} بين المحاولتين. هل تسمع فرقًا؟`
		}
		const hint = !phoneme && arabicExample(word.toLowerCase())
		return hint || `استمع إلى كلمة ${isolate(word)} في المحاولتين. ما الفرق بينهما؟`
	}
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

// Local American English cues describe a movement to try, never a diagnosis.
export function articulationCue(sound?: string, language: Language = "en") {
	if (language === "ar") return arabicArticulation(soundKey(sound))
	switch (sound) {
		case "r":
		case "ɹ": return "Lift your tongue slightly without touching the roof of your mouth. Try the word slowly."
		case "ð": return "Let the tip of your tongue peek between your teeth and hum gently as you blow air out."
		case "w": return "Round your lips, then open them as you move into the vowel."
		case "ʃ": return "Round your lips slightly and let the air flow out in a soft “sh”."
		case "f": return "Touch your top teeth lightly to your lower lip and let the air flow through."
		case "eɪ": return "Say “ay” slowly. Feel your jaw close a little as the vowel glides."
		case "s": return "Bring your teeth close and send a thin stream of air forward. Keep the hiss steady."
		case "z": return "Bring your teeth close and let your voice buzz while the air flows."
		case "v": return "Rest your top teeth on your lower lip. Add a gentle buzz as you breathe out."
		case "l": return "Touch the tip of your tongue just behind your top teeth. Let air pass around the sides."
		case "m": return "Close your lips lightly and hum through your nose."
		case "n": return "Touch your tongue behind your top teeth and hum through your nose."
		case "ŋ": return "Lift the back of your tongue and let the hum come through your nose."
		case "p": return "Close your lips, then release them together in a short puff."
		case "b": return "Close both lips lightly, then let your voice come through as they open."
		case "t": case "d": return "Touch your tongue to the ridge behind your top teeth, then release it quickly."
		case "k": case "ɡ": return "Lift the back of your tongue to stop the air briefly, then let it drop."
		case "h": return "Breathe out softly with your mouth already shaped for the next vowel."
		case "j": return "Lift the middle of your tongue high, then glide straight into the vowel."
		case "tʃ": case "dʒ": return "Start with your tongue just behind the ridge above your teeth. Release it into a short rush of air."
		case "ʒ": return "Round your lips a little. Add a gentle buzz to a soft “sh” sound."
		case "i": return "Lift the front of your tongue high and let your lips spread a little."
		case "ɪ": return "Relax your lips and lower your tongue a little from an “ee” position."
		case "æ": return "Keep your tongue forward and let your jaw drop as you say the vowel."
		case "ɛ": return "Keep your lips relaxed and open your jaw a little, as in “bed”."
		case "ə": return "Relax your jaw and tongue. Make the vowel light and quick."
		case "ɚ": case "ɝ": return "Pull your tongue back slightly. Keep the tip clear of the roof of your mouth."
		case "ɑ": return "Drop your jaw and keep your lips relaxed as you say “ah”."
		case "ɔ": return "Open your jaw and round your lips slightly, as in “saw”."
		case "ʌ": return "Keep your tongue relaxed in the middle of your mouth, as in “sun”."
		case "u": return "Round your lips and lift the back of your tongue, as in “blue”."
		case "ʊ": return "Round your lips loosely and keep the vowel short, as in “book”."
		case "aɪ": return "Start with your jaw open. Lift the front of your tongue as your jaw closes."
		case "oʊ": return "Round your lips a little, then bring them closer as you finish the vowel."
		case "aʊ": return "Start with your jaw open and bring your lips into a rounded shape."
		case "ɔɪ": return "Start with rounded lips, then spread them slightly as you finish the vowel."
	}
}

export function sampleTip(word: string, score: WordScore, sound = weakestSound(score), language: Language = "en") {
	return articulationCue(sound, language) ?? (soundName(sound) ? listeningCue(word, score, sound, language) : exampleCue(word, language))
}

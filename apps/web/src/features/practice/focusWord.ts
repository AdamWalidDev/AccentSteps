import type { Passage } from "./passage"
import type { WordScore } from "./PassageRecorder"

const separators = /([\s.,!?;:]+)/g

export function splitPassage(text: string) {
	return text.split(separators)
}

function normalize(word: string) {
	return word.toLowerCase().replace(separators, "")
}

// costs[i] is the fewest word edits needed to match the speech up to passage position i.
function alignmentCosts(passage: string[], spoken: string[]) {
	// Leading passage words are free because a recording can start anywhere.
	let costs = new Array<number>(passage.length + 1).fill(0)
	for (const word of spoken) {
		const next = [costs[0] + 1]
		for (let i = 0; i < passage.length; i++) {
			next.push(Math.min(
				costs[i] + (word === passage[i] ? 0 : 1), // match or replace
				costs[i + 1] + 1, // extra spoken word
				next[i] + 1, // skipped passage word
			))
		}
		costs = next
	}
	return costs
}

function wordIndexes(parts: string[]) {
	return parts.flatMap((part, i) => normalize(part) ? [i] : [])
}

export function exampleTiming(parts: string[], focusIndex: number, words: Passage["exampleWords"]) {
	const position = wordIndexes(parts).indexOf(focusIndex)
	const entry = words[position]
	if (!entry || entry[0] !== parts[focusIndex]) return null

	const [, startMs, endMs] = entry
	return { startMs, durationMs: endMs - startMs }
}

export function findFocusIndex(parts: string[], scores: WordScore[], focusWord?: WordScore) {
	const focus = focusWord ? scores.indexOf(focusWord) : -1
	if (focus === -1) return -1

	// Skip separators while matching, but keep the original indexes for highlighting.
	const partIndexes = wordIndexes(parts)
	const words = partIndexes.map(i => normalize(parts[i]))
	const spoken = scores.map(score => normalize(score.word))
	const candidates = words.flatMap((word, i) => word === spoken[focus] ? [i] : [])
	if (candidates.length === 0) return -1
	if (candidates.length === 1) return partIndexes[candidates[0]]

	// Reading backwards lets the same calculation handle a recording that ends early.
	const before = alignmentCosts(words, spoken.slice(0, focus))
	const after = alignmentCosts(words.toReversed(), spoken.slice(focus + 1).reverse()).reverse()
	const ranked = candidates.map(i => ({
		partIndex: partIndexes[i],
		cost: before[i] + after[i + 1],
	})).sort((a, b) => a.cost - b.cost)

	// Don't guess when two occurrences fit equally well.
	return ranked[0].cost === ranked[1].cost ? -1 : ranked[0].partIndex
}

export const reviewThreshold = 80
const minimumGain = 10

export type PracticeTarget = { index: number; accuracy: number }

function isScored(word: WordScore) {
	return word.accuracy >= 0 && word.accuracy <= 100 && Number.isFinite(word.accuracy)
		&& word.errorType !== "Omission" && word.errorType !== "Insertion"
}

// Match each spoken word once. Keep the weakest reading for coaching, but
// never compare two takes when the same position was read more than once.
export function getWordHighlights(parts: string[], scores: WordScore[], previous?: PracticeTarget) {
	const highlights = new Map<number, WordScore>()
	const matched = new Map<number, WordScore>()
	const repeated = new Set<number>()
	let weakestIndex = -1
	let lowestAccuracy = reviewThreshold

	for (const score of scores) {
		if (!isScored(score)) continue
		const index = findFocusIndex(parts, scores, score)
		if (index === -1) continue
		const other = matched.get(index)
		if (other) repeated.add(index)
		if (other && other.accuracy <= score.accuracy) continue
		matched.set(index, score)
		if (score.accuracy >= reviewThreshold) continue

		highlights.set(index, score)
		if (score.accuracy < lowestAccuracy) {
			lowestAccuracy = score.accuracy
			weakestIndex = index
		}
	}
	const retried = previous && matched.get(previous.index)
	for (const index of repeated) matched.delete(index)

	const improvement = previous && retried && retried.accuracy - previous.accuracy >= minimumGain
		? { ...previous, score: retried }
		: undefined
	const allPassed = matched.size > 0 && scores.every(score => isScored(score) && score.accuracy >= reviewThreshold)
	return { highlights, matched, weakestIndex, allPassed, improvement }
}

export type AssessedTake = {
	audio: Blob
	scores: WordScore[]
	matched: Map<number, WordScore>
}

export function reviewTake(parts: string[], scores: WordScore[], audio: Blob, first?: AssessedTake, target?: PracticeTarget) {
	const { highlights, matched, weakestIndex, allPassed, improvement } = getWordHighlights(parts, scores, target)
	const latest: AssessedTake = { audio, scores, matched }
	const improved = new Set<number>()
	let focus = weakestIndex

	if (first) {
		let fallback: number | undefined
		let lowest = Infinity
		for (const [index, word] of matched) {
			const original = first.matched.get(index)
			if (!original || !validTiming(original) || !validTiming(word)) continue
			if (original.accuracy < lowest) {
				fallback = index
				lowest = original.accuracy
			}
			if (original.accuracy < reviewThreshold && word.accuracy >= reviewThreshold &&
				word.accuracy - original.accuracy >= minimumGain) {
				improved.add(index)
				highlights.set(index, word)
				if (focus === -1) focus = index
			}
		}

		// Finishing work on the chosen word takes priority over a new weak word.
		const retried = target && matched.get(target.index)
		if (target && retried) {
			focus = target.index
			highlights.set(focus, retried)
		} else if (!target && allPassed && focus === -1 && fallback !== undefined) {
			// Two strong readings can still be compared without suggesting a mistake.
			focus = fallback
			highlights.set(focus, matched.get(focus)!)
		}
	}

	// Green compares with the first take. Celebrate only a fresh crossing
	// with a substantial gain over the immediately preceding attempt as well.
	const celebrate = improvement && improvement.accuracy < reviewThreshold && improved.has(improvement.index)
		? improvement.index : undefined
	return { latest, first, highlights, improved, focus, allPassed, celebrate }
}

// Offer a single next step without switching away from the learner's comparison.
export function nextPracticeWord(review: ReturnType<typeof reviewTake>, current: number) {
	if (!review.improved.has(current)) return
	let next: { index: number; word: WordScore } | undefined
	for (const [index, word] of review.latest.matched) {
		if (index === current || word.accuracy >= reviewThreshold || !validTiming(word)) continue
		if (!next || word.accuracy < next.word.accuracy) next = { index, word }
	}
	return next
}

export type TimedWord = WordScore & { startMs: number; durationMs: number }

export function validTiming(score: WordScore): score is TimedWord {
	const { startMs, durationMs } = score
	return startMs != null && Number.isFinite(startMs) && startMs >= 0 &&
		durationMs != null && Number.isFinite(durationMs) && durationMs > 0
}

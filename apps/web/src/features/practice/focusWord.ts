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

export function getWordHighlights(parts: string[], scores: WordScore[]) {
	const highlights = new Map<number, WordScore>()
	let weakestIndex = -1
	let lowestAccuracy = reviewThreshold

	for (const score of scores) {
		if (!Number.isFinite(score.accuracy) || score.accuracy < 0 || score.accuracy >= reviewThreshold) continue

		// Use the entire take for context, including correctly pronounced words.
		const index = findFocusIndex(parts, scores, score)
		if (index === -1) continue

		// A learner may say the same passage word more than once.
		const previous = highlights.get(index)
		if (previous && previous.accuracy <= score.accuracy) continue
		highlights.set(index, score)
		if (score.accuracy < lowestAccuracy) {
			lowestAccuracy = score.accuracy
			weakestIndex = index
		}
	}

	const allPassed = scores.length > 0 && scores.every(score => score.accuracy >= reviewThreshold)
	return { highlights, weakestIndex, allPassed }
}

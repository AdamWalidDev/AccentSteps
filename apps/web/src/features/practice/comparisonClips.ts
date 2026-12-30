import { exampleTiming, validTiming, type AssessedTake, type TimedWord } from "./focusWord.ts"
import type { Passage } from "./passage"
import type { WordScore } from "./PassageRecorder"

type WordEntry = {
	index: number
	first: TimedWord
	latest: TimedWord
	example: { startMs: number; durationMs: number }
}

function consecutive(take: AssessedTake, left: TimedWord, right: TimedWord) {
	const gap = right.startMs - (left.startMs + left.durationMs)
	// Leave room for timestamp rounding, but never span a restart or long pause.
	return take.scores.indexOf(right) === take.scores.indexOf(left) + 1 &&
		right.startMs > left.startMs && gap >= -20 && gap < 700
}

function span(from: WordEntry["example"], to: WordEntry["example"]) {
	return { startMs: from.startMs, durationMs: to.startMs + to.durationMs - from.startMs }
}

// Use identical words in all three clips, with independent timestamps per voice.
// A missing neighbour shortens the phrase. A missing target disables pairing.
export function comparisonClips(parts: string[], index: number, word: WordScore, example: Passage["exampleWords"],
	latest: AssessedTake, first?: AssessedTake) {
	const single = {
		prefix: "", suffix: "", first: null, latest: word, example: exampleTiming(parts, index, example),
	}
	if (!first) return single

	const entry = (i: number): WordEntry | undefined => {
		const a = first.matched.get(i)
		const b = latest.matched.get(i)
		const timing = exampleTiming(parts, i, example)
		if (a && b && validTiming(a) && validTiming(b) && timing && timing.durationMs > 0) {
			return { index: i, first: a, latest: b, example: timing }
		}
	}

	const target = entry(index)
	if (!target || target.latest !== word) return single

	const adjoining = (left: WordEntry, right: WordEntry) => {
		return /^\s+$/.test(parts[left.index + 1]) &&
			consecutive(first, left.first, right.first) && consecutive(latest, left.latest, right.latest)
	}

	// splitPassage alternates words with separators. Prefer one word before
	// and two after, then extend the other side at a phrase boundary.
	const previous = entry(index - 2)
	let left = previous && adjoining(previous, target) ? previous : target
	let right = target
	const maxWords = 4
	for (let length = left === target ? 1 : 2; length < maxWords; length++) {
		const next = entry(right.index + 2)
		if (next && adjoining(right, next)) {
			right = next
			continue
		}
		const earlier = entry(left.index - 2)
		if (!earlier || !adjoining(earlier, left)) break
		left = earlier
	}

	return {
		prefix: parts.slice(left.index, index).join(""),
		suffix: parts.slice(index + 1, right.index + 1).join(""),
		first: span(left.first, right.first),
		latest: span(left.latest, right.latest),
		example: span(left.example, right.example),
	}
}

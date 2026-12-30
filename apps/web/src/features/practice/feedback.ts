import { weakestSound } from "./coachingSound.ts"
import type { WordScore } from "./PassageRecorder"

export class FeedbackLimitError extends Error {}

export type CoachingTip = {
	text: string
	phoneme: string | null
}

export async function fetchFeedback(focusWord: WordScore, signal: AbortSignal): Promise<CoachingTip | null> {
	if (!weakestSound(focusWord)) return null

	const response = await fetch("/feedback", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ focusWord }),
		signal,
	})
	if (response.status === 429) throw new FeedbackLimitError("Daily feedback limit reached")
	if (!response.ok) throw new Error(`Feedback failed (HTTP ${response.status})`)

	const result = await response.json()
	if (result.feedback === null) return null
	if (typeof result.feedback !== "string") throw new Error("Invalid feedback response")

	const text = result.feedback.trim()
	const phoneme = result.weakestPhoneme?.phoneme
	return text ? { text, phoneme: typeof phoneme === "string" ? phoneme : null } : null
}

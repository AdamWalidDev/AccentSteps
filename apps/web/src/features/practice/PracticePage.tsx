import { useEffect, useRef, useState } from "react"
import ExampleAudio from "./ExampleAudio"
import { fetchFeedback, type CoachingTip } from "./feedback"
import WordComparison from "./WordComparison"
import { exampleTiming, findFocusIndex, splitPassage } from "./focusWord"
import { passages } from "./passage"
import PassageRecorder, { type RecorderStatus, type WordScore } from "./PassageRecorder"

type PracticePageProps = {
	initialPassageId: number
	onBack: () => void
}

type FeedbackResult = { status: "ready"; tip: CoachingTip | null } | { status: "error" }

export default function PracticePage({ initialPassageId, onBack }: PracticePageProps) {
	const [status, setStatus] = useState<RecorderStatus>("idle")
	const activeAudio = useRef<Pick<HTMLAudioElement, "pause"> | null>(null)
	const discardDialog = useRef<HTMLDialogElement>(null)
	const [scoredTake, setScoredTake] = useState<Blob>()
	const [wordScores, setWordScores] = useState<WordScore[]>([])
	const [feedback, setFeedback] = useState<FeedbackResult | null>(null)
	const [passageIndex, setPassageIndex] = useState(() =>
		Math.max(0, passages.findIndex(passage => passage.id === initialPassageId))
	)
	const passage = passages[passageIndex]
	const wordCount = passage.text.match(/\S+/g)?.length ?? 0
	const parts = splitPassage(passage.text)
	const focusWord = wordScores.toSorted((a, b) => a.accuracy - b.accuracy)[0]
	const focusIndex = findFocusIndex(parts, wordScores, focusWord)
	const showFeedback = focusWord !== undefined && focusIndex !== -1

	// The full recordings and word clips share one playback control.
	function selectAudio(next: Pick<HTMLAudioElement, "pause"> | null) {
		if (activeAudio.current !== next) activeAudio.current?.pause()
		activeAudio.current = next
	}

	useEffect(() => {
		return () => selectAudio(null)
	}, [passage.id])

	useEffect(() => {
		if (!showFeedback || feedback !== null) return

		const controller = new AbortController()
		const { signal } = controller
		fetchFeedback(focusWord, signal)
			.then(tip => {
				if (!signal.aborted) setFeedback({ status: "ready", tip })
			})
			.catch(() => {
				if (!signal.aborted) setFeedback({ status: "error" })
			})

		return () => controller.abort()
	}, [focusWord, showFeedback, feedback])

	function handleWordScores(scores: WordScore[], take?: Blob) {
		setScoredTake(take)
		setWordScores(scores)
		setFeedback(null)
	}

	function handleNextPassage() {
		handleWordScores([])
		setPassageIndex(i => (i + 1) % passages.length)
	}

	function handleBackToLessons() {
		if (status === "recording") {
			discardDialog.current?.showModal()
			return
		}
		onBack()
	}

	return (
		<main className="main-content">
			<header
				className="lesson-banner"
				style={{ backgroundImage: `var(--banner-fade), url(/images/${passage.image})` }}
			>
				<button
					type="button"
					className="back-to-lessons"
					aria-label="Back to lessons"
					aria-haspopup={status === "recording" ? "dialog" : undefined}
					onClick={handleBackToLessons}
					disabled={status === "starting" || status === "uploading"}
				>
					<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
						strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
						<path d="m15 5-7 7 7 7" />
					</svg>
					Lessons
				</button>
				<div aria-live="polite" aria-atomic="true">
					<h1>{passage.title}</h1>
					<p className="lesson-meta">
						{passage.difficulty} <span aria-hidden="true">•</span> {wordCount} {wordCount === 1 ? "word" : "words"}
					</p>
				</div>
			</header>

			{status === "recording" && (
				<dialog
					ref={discardDialog}
					className="discard-dialog"
					aria-labelledby="discard-title"
					aria-describedby="discard-description"
					onClick={event => {
						if (event.target === event.currentTarget) event.currentTarget.close()
					}}
				>
					<form method="dialog">
						<svg width="36" height="36" viewBox="0 0 32 32" fill="none" stroke="currentColor"
							strokeWidth="5" strokeLinecap="round" aria-hidden="true">
							<path d="M4 14v4M12 9v14M20 4v24M28 12v8" />
						</svg>
						<h2 id="discard-title">Discard this recording?</h2>
						<p id="discard-description">You’ll lose this take if you go back to lessons.</p>
						<button type="submit" className="keep-recording">Keep recording</button>
						<button type="button" className="discard-recording" onClick={onBack}>
							Discard recording
						</button>
					</form>
				</dialog>
			)}

			<section className="practice-card">
				<header className="passage-heading">
					<h2 className="practice-card-title">Reading passage</h2>
					<ExampleAudio
						key={passage.id}
						src={passage.audio}
						disabled={status === "starting" || status === "recording"}
						selectAudio={selectAudio}
					/>
				</header>
				<p className="practice-text">
					{parts.map((part, i) => (
						<span key={i} className={i === focusIndex ? "focus-word" : undefined}>
							{part}
						</span>
					))}
				</p>
				<PassageRecorder
					key={passageIndex}
					passage={passage.text}
					hasAssessment={showFeedback}
					status={status}
					selectAudio={selectAudio}
					onStatusChange={setStatus}
					onWordScores={handleWordScores}
				>
					<button
						className="next-passage"
						disabled={status !== "idle"}
						onClick={handleNextPassage}
					>
						Next passage <span aria-hidden="true">→</span>
					</button>
				</PassageRecorder>
			</section>

			{showFeedback && (
				<section className="focus-word-card" aria-labelledby="feedback-title">
					<h2 id="feedback-title">
						<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor"
							strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
							<path d="M5 3h14a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-9l-5 4v-4a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z" />
							<path d="M8 9v3m4-5v7m4-5v3" />
						</svg>
						Coach feedback
					</h2>
					<p className="feedback-word">{parts[focusIndex]}</p>
					<p className="focus-word-accuracy">{Math.round(focusWord.accuracy)}% accuracy</p>
					<div className="coaching-tip" role="status" aria-atomic="true">
						{!feedback && <p>Getting your pronunciation tip…</p>}
						{feedback?.status === "ready" && (feedback.tip ? (
							<>
								{feedback.tip.phoneme && <h3>Practise the /{feedback.tip.phoneme}/ sound</h3>}
								<p>{feedback.tip.text}</p>
							</>
						) : <p>No pronunciation tip is available for this word.</p>)}
						{feedback?.status === "error" && (
							<>
								<p>We couldn’t load your pronunciation tip.</p>
								<button type="button" className="retry-feedback" onClick={() => setFeedback(null)}>
									Try again
								</button>
							</>
						)}
					</div>
					{scoredTake && (
						<WordComparison
							word={parts[focusIndex]}
							take={scoredTake}
							takeTiming={focusWord}
							example={passage.audio}
							exampleTiming={exampleTiming(parts, focusIndex, passage.exampleWords)}
							disabled={status !== "idle"}
							selectAudio={selectAudio}
						/>
					)}
				</section>
			)}
		</main>
	)
}

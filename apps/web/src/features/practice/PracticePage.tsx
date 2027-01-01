import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import ListeningCard from "./ListeningCard"
import { listeningTargets, type ListeningTarget } from "./listening"
import { usePracticeAudio } from "./usePracticeAudio"
import ExampleAudio from "./ExampleAudio"
import MobileMenu, { type AccountAction } from "./MobileMenu"
import CoachFox from "./CoachFox"
import LessonArtwork from "./LessonArtwork"
import { FeedbackLimitError, fetchFeedback, type CoachingTip } from "./feedback"
import WordComparison from "./WordComparison"
import { PracticeActivity } from "./practiceActivity"
import { nextPracticeWord, reviewTake, reviewThreshold, splitPassage, validTiming, type AssessedTake, type PracticeTarget } from "./focusWord"
import { addImprovements, completeTake, type PracticeSession, type SoundFocus } from "./Lessons/practiceSession"
import { comparisonClips } from "./comparisonClips"
import { listeningCue, sampleTip } from "./listeningCue"
import { practicePrompt, retakeCue, soundName, tipText, weakestSound } from "./coachingSound"
import { nextPassageIndex, passages, type Passage } from "./passage"
import { useDesktopLayout } from "./useDesktopLayout"
import PassageRecorder, { type WordScore } from "./PassageRecorder"
import type { PracticeNavigation } from "./usePracticeNavigation"
import "./DesktopPractice.css"

type PracticePageProps = {
	account?: AccountAction
	uploadsEnabled: boolean
	guestTrial: boolean
	passageId: number
	selectedDifficulty: Passage["difficulty"] | null
	session?: PracticeSession
	initialTarget?: SoundFocus
	onSessionChange: (session: PracticeSession) => void
	navigation: PracticeNavigation
	slowExamples: boolean
	onSlowChange: (slow: boolean) => void
}

type Review = ReturnType<typeof reviewTake> & { takeNumber: number }
type FeedbackResult =
	| { status: "loading" }
	| { status: "ready"; tip: CoachingTip | null }
	| { status: "limited" }
	| { status: "error" }

type WordFeedback = FeedbackResult & { source: WordScore }

function showDiscardDialog(dialog: HTMLDialogElement | null) {
	dialog?.showModal()
}

export default function PracticePage({
	account, guestTrial, passageId, initialTarget, session, onSessionChange, selectedDifficulty, uploadsEnabled,
	navigation, slowExamples, onSlowChange,
}: PracticePageProps) {
	const { status, discard } = navigation
	const [suggestion, setSuggestion] = useState(initialTarget)
	const [preparing, setPreparing] = useState(true)
	const [listeningIndex, setListeningIndex] = useState<number>()
	const reading = useRef<HTMLParagraphElement>(null)
	const [review, setReview] = useState<Review>()
	// Green words belong to the review. Only its initial presentation celebrates.
	const [celebrating, setCelebrating] = useState(false)
	// A new local take can keep the last assessment as a reference, never as its own score.
	const [localRetake, setLocalRetake] = useState(false)
	const showReview = !localRetake && (status === "idle" || status === "starting")
	const wide = useDesktopLayout()
	const hasFeedback = showReview && !!review
	const mobileReview = !wide && !!review
	const keepFeedback = hasFeedback || mobileReview
	const [focusIndex, setFocusIndex] = useState(-1)
	const [feedbackByIndex, setFeedbackByIndex] = useState<Partial<Record<number, WordFeedback>>>({})
	const feedbackController = useRef<AbortController | null>(null)
	const feedbackCard = useRef<HTMLElement>(null)
	const firstTake = useRef<AssessedTake | undefined>(undefined)
	const [retakeTarget, setRetakeTarget] = useState<PracticeTarget & { cue: string; sound?: string }>()
	const count = useContext(PracticeActivity)
	const comparisonReported = useRef(false)
	const passageIndex = passages.findIndex(passage => passage.id === passageId)
	const passage = passages[passageIndex]
	const wordCount = passage.text.match(/\S+/g)?.length ?? 0
	const parts = useMemo(() => splitPassage(passage.text), [passage])
	const targets = useMemo(() => listeningTargets(passage, parts), [passage, parts])
	const focusWord = review?.highlights.get(focusIndex)
	const feedback = focusWord ? feedbackByIndex[focusIndex] : undefined
	const tip = feedback?.status === "ready" ? feedback.tip : null
	const target = tip?.phoneme ?? (guestTrial && focusWord ? weakestSound(focusWord) : feedback && weakestSound(feedback.source))
	const selected = review?.latest.matched.get(focusIndex)
	// The recorder needs the same cue at microphone start and completion.
	const guide = hasFeedback ? selected && {
		index: focusIndex,
		accuracy: selected.accuracy,
		cue: retakeCue(parts[focusIndex], target),
		sound: feedback && validTiming(feedback.source) && validTiming(selected) ? target : undefined,
	} : retakeTarget
	const suggestedIndex = suggestion ? parts.indexOf(suggestion.word) : -1
	const suggestedSound = soundName(suggestion?.sound)
	const listening = targets.get(listeningIndex ?? suggestedIndex)
	const canListen = preparing && status === "idle"
	const expanded = wide && !hasFeedback && !(canListen && listening)
	const audio = usePracticeAudio(passage.audio, slowExamples, expanded || (canListen && !!listening), targets)
	const { selectAudio } = audio
	const phrase = audio.playing === "phrase" && listening?.phrase
	const prompt = focusWord && practicePrompt(parts[focusIndex], target)
	const clips = review && focusWord && comparisonClips(parts, focusIndex, focusWord, passage.exampleWords,
		review.latest, review.first)
	const original = clips?.first && review?.first?.matched.get(focusIndex)
	const paired = !!original
	const improved = review?.improved.has(focusIndex)
	const needsTip = focusWord && focusWord.accuracy < reviewThreshold
	const nextWord = review && paired && nextPracticeWord(review, focusIndex)
	const heading = improved ? "Your score improved" : paired ? "Compare your takes"
		: needsTip ? "Worth another try" : review?.allPassed ? "Nice work!" : "Coach feedback"
	const feedbackPose = celebrating ? "celebrating"
		: needsTip && feedback?.status === "loading" ? "thinking"
		: focusWord ? "coaching" : "resting"

	function listenToWord(item: ListeningTarget) {
		if (item.index !== suggestedIndex) setSuggestion(undefined)
		setListeningIndex(item.index)
		audio.listen(item, "word")
	}

	function closeListening() {
		selectAudio(null)
		setSuggestion(undefined)
		setListeningIndex(undefined)
		reading.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
	}

	useEffect(() => {
		return () => feedbackController.current?.abort()
	}, [passage.id])

	useEffect(() => {
		const card = feedbackCard.current
		if (!card || !window.matchMedia("(width < 800px)").matches) return
		// Scroll only as far as necessary to clear the fixed mobile recording actions.
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
		card.scrollIntoView({ block: "nearest", behavior: reduced ? "instant" : "smooth" })
	}, [review])

	useEffect(() => {
		if (!mobileReview || status !== "recording") return
		// The footer is fixed. Reveal only the part of the reading that scrolled off screen.
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
		reading.current?.scrollIntoView({ block: "nearest", behavior: reduced ? "instant" : "smooth" })
	}, [mobileReview, status])

	// The API coaches a word and sound. Keep that target and its tip for this
	// passage position across retakes, even if a different sound scores lower.
	async function loadFeedback(index: number, word: WordScore) {
		if (!uploadsEnabled || !weakestSound(word)) return

		feedbackController.current ??= new AbortController()
		const { signal } = feedbackController.current
		function update(result: FeedbackResult) {
			if (!signal.aborted) setFeedbackByIndex(previous => ({ ...previous, [index]: { ...result, source: word } }))
		}

		update({ status: "loading" })
		try {
			const tip = await fetchFeedback(word, signal)
			update({ status: "ready", tip })
		} catch (error) {
			update({ status: error instanceof FeedbackLimitError ? "limited" : "error" })
		}
	}

	function focusOnWord(result: Review, index: number) {
		setFocusIndex(index)
		// A repeated word still has a weakest reading to coach, even when it can't be paired.
		const word = result.highlights.get(index)
		if (word && word.accuracy < reviewThreshold && !feedbackByIndex[index]) void loadFeedback(index, word)
	}

	function handleWordScores(scores: WordScore[], take?: Blob, takeNumber = 1) {
		setLocalRetake(false)
		if (!scores.length || !take) {
			setReview(undefined)
			setCelebrating(false)
			setFocusIndex(-1)
			return
		}

		const result = { ...reviewTake(parts, scores, take, firstTake.current, retakeTarget), takeNumber }
		setSuggestion(undefined)
		if (session && result.improved.size) {
			onSessionChange(addImprovements(session, parts, result.improved))
		}
		comparisonReported.current = false
		// Keep just the first matched assessment and the current take for this passage.
		if (!firstTake.current && result.latest.matched.size) firstTake.current = result.latest
		setReview(result)
		setCelebrating(result.celebrate === result.focus || (result.allPassed && !result.first))
		focusOnWord(result, result.focus)
	}

	// Word changes, cancelled retakes and player remounts all belong to one assessment.
	const reportComparison = useCallback(() => {
		if (comparisonReported.current) return
		comparisonReported.current = true
		void count?.("comparisonReady")
	}, [count])

	function handleTakeCaptured(timedOut: boolean) {
		setPreparing(false)
		setListeningIndex(undefined)
		if (mobileReview) setLocalRetake(true)
		else handleWordScores([])
		if (timedOut) return
		const focus = guide?.sound ? { word: parts[guide.index], sound: guide.sound } : suggestion
		onSessionChange(completeTake(session, passage.id, focus))
	}

	function handleTakeStart() {
		setCelebrating(false)
		setRetakeTarget(guide)
	}

	function selectWord(index: number, moveFocus = false) {
		if (review && index !== focusIndex) {
			selectAudio(null)
			setCelebrating(false)
			focusOnWord(review, index)
		}
		// Scroll after React has laid out the newly selected word and tip.
		requestAnimationFrame(() => {
			if (moveFocus) feedbackCard.current?.focus({ preventScroll: true })
			feedbackCard.current?.scrollIntoView({ block: "nearest" })
		})
	}

	return (
		<main className="main-content" data-mobile-review={mobileReview ? (uploadsEnabled ? "beta" : "guest") : undefined}>
			<header className="practice-header">
				<img src="/images/accentsteps-wordmark.svg" alt="AccentSteps" />
				<img src="/images/us-flag.svg" width="24" height="16" alt={wide ? "" : "American English"} />
				{wide && <span className="accent-name">American English</span>}
				<button
					type="button"
					className="back-to-lessons"
					aria-label="Back to lessons"
					aria-haspopup={status === "recording" ? "dialog" : undefined}
					onClick={navigation.lessons}
					disabled={status !== "idle" && status !== "recording"}
				>
					<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
						strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
						<path d="m15 5-7 7 7 7" />
					</svg>
					Lessons
				</button>
				{!wide && (
					<MobileMenu account={account} currentId={passage.id} onLessons={navigation.lessons}
						disabled={status !== "idle"}
						menu={navigation.menu} onPassage={navigation.startPractice} />
				)}
			</header>
			<header className="lesson-banner" data-image={passage.image}>
				<LessonArtwork key={passage.image} image={passage.image} />
				<p className="practice-eyebrow">{guestTrial ? "Free sample" : "Daily practice"}</p>
				<div aria-live="polite" aria-atomic="true">
					<h1>{passage.title}</h1>
					<p className="lesson-meta">
						{passage.difficulty} <span aria-hidden="true">•</span> {wordCount} {wordCount === 1 ? "word" : "words"}
					</p>
				</div>
			</header>

			{discard && (
				<dialog
					ref={showDiscardDialog}
					onClose={discard.keep}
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
						<p id="discard-description">You’ll lose this take if you leave this passage.</p>
						<button type="submit" className="keep-recording">Keep recording</button>
						<button type="button" className="discard-recording" onClick={discard.leave}>
							Discard recording
						</button>
					</form>
				</dialog>
			)}

			<div className={wide && !hasFeedback ? "practice-pair" : "practice-column"}>
				<section className="practice-card" data-listening={canListen && listening ? "" : undefined}>
					<header className="passage-heading">
						<h2 className="practice-card-title">
							{wide && (
								<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
									strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
									<path d="M12 6C9 4 5 4 2 4.7v15C5 19 9 19 12 21c3-2 7-2 10-1.3v-15C19 4 15 4 12 6v15" />
								</svg>
							)}
							Reading passage
						</h2>
						<ExampleAudio
							key={passage.id}
							src={passage.audio}
							expanded={expanded}
							decoded={expanded ? audio.decoded : undefined}
							onPlaying={canListen ? audio.trackExample : undefined}
							slow={slowExamples}
							onSlowChange={onSlowChange}
							disabled={status !== "idle"}
							selectAudio={selectAudio}
						/>
					</header>
					<p className="practice-text" ref={reading}>
						{parts.map((part, index) => {
							// Keep trailing punctuation with its word, outside the button's name.
							if (canListen && targets.has(index - 1)) return part.slice(part.trimEnd().length)
							const item = canListen && targets.get(index)
							if (item) return (
								<span key={index} className="listening-token">
									<button type="button" className={index === suggestedIndex ? "listen-word retake-target" : "listen-word"}
										aria-pressed={listening?.index === index}
										data-phrase={phrase && index >= phrase.first && index <= phrase.last ? "" : undefined}
										data-speaking={audio.speaking === index ? "" : undefined}
										onClick={() => listenToWord(item)}>{part}</button>
									{parts[index + 1]?.trimEnd()}
								</span>
							)
							if (mobileReview && !hasFeedback && review.highlights.has(index)) {
								return <span key={index} className={index === guide?.index ? "retake-word retake-target" : "retake-word"}>{part}</span>
							}
							if (!hasFeedback && index === (guide?.index ?? listening?.index)) return <mark key={index} className="retake-target">{part}</mark>
							const word = showReview && review?.highlights.get(index)
							if (!word) return part
							const progress = review?.improved.has(index)
							const style = progress ? " improved-word" : word.accuracy >= reviewThreshold ? " reviewed-word" : ""
							return (
								<button
									key={index}
									type="button"
									className={"focus-word" + style}
									data-celebrate={celebrating && review?.celebrate === index ? "" : undefined}
									aria-pressed={index === focusIndex}
									aria-label={`${part}, ${progress ? "improved, " : ""}${word.accuracy}% accuracy`}
									aria-controls="coach-feedback"
									disabled={status !== "idle"}
									onClick={() => selectWord(index)}
								>
									{part}
								</button>
							)
						})}
					</p>
					<audio className="listening-clip" {...audio.playerProps} />
					{!keepFeedback && targets.size > 0 && (
						<p className="tap-hint" aria-hidden={!canListen}>
							<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
								strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
								<path d="M5 10V8a5 5 0 0 1 10 0M11 14V8a1.6 1.6 0 0 0-3.2 0v8l-1.6-1.7c-1.6-1.5-3.7.5-2.4 2.2l3.8 4.2q.8 1 2.5 1h6.3a3 3 0 0 0 3-3v-4.9a1.5 1.5 0 0 0-3 0v-1.2a1.4 1.4 0 0 0-2.8 0v-.9a1.3 1.3 0 0 0-2.6 0" />
							</svg>
							Tap any word to hear it
						</p>
					)}
					{keepFeedback && review && review.highlights.size > 1 && (
						<p className="word-hint" aria-hidden={!hasFeedback}>Select a highlighted word for feedback.</p>
					)}
				</section>
				<PassageRecorder
					hasFeedback={hasFeedback}
					mobileReview={mobileReview}
					guestTrial={guestTrial}
					cue={guide?.cue ?? (listening && retakeCue(parts[listening.index], suggestion?.sound))}
					listeningCard={canListen && listening ? (
						<ListeningCard target={listening} parts={parts} playing={audio.playing}
							loading={!audio.decoded} failed={audio.failed}
							cue={suggestion && suggestedSound
								? `Listen for the ${suggestedSound} at the start of “${suggestion.word}”.` : undefined}
							onListen={kind => audio.playing === kind ? selectAudio(null) : audio.listen(listening, kind)}
							onClose={closeListening} />
					) : undefined}
					onTakeCaptured={handleTakeCaptured}
					passage={passage.text}
					uploadsEnabled={uploadsEnabled}
					status={status}
					selectAudio={selectAudio}
					onStatusChange={navigation.onStatusChange}
					onTakeStart={handleTakeStart}
					onWordScores={handleWordScores}
					onNext={() => navigation.startPractice(passages[nextPassageIndex(passageIndex, selectedDifficulty)].id)}
				/>
			</div>

			{review && keepFeedback && (
				<section ref={feedbackCard} id="coach-feedback" className="focus-word-card" data-improved={improved || undefined} aria-labelledby="feedback-title"
					tabIndex={-1}>
					<div className="feedback-intro">
						<CoachFox pose={feedbackPose} />
						<div className="feedback-summary">
							<h2 id="feedback-title">
								<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor"
									strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
									{improved ? <path d="M22 11a10 10 0 1 1-5-8M7 11l5 5L22 4" /> : (
										<>
											<path d="M5 3h14a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-9l-5 4v-4a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z" />
											<path d="M8 9v3m4-5v7m4-5v3" />
										</>
									)}
								</svg>
								{mobileReview && !hasFeedback && (original || !focusWord) ? "Last check" : heading}
							</h2>
							{focusWord && (
								<>
									<p className="feedback-word">{parts[focusIndex]}</p>
									<p className="focus-word-accuracy" role="status" aria-label={original
										? `Word score, first take ${original.accuracy}%, latest take ${focusWord.accuracy}%`
										: undefined}>
										{mobileReview && !original
											? `${review.takeNumber === 1 ? "First take" : "Take " + review.takeNumber} · ${focusWord.accuracy}% accuracy`
											: <>Word score {original && <span>{original.accuracy}% → </span>}{focusWord.accuracy}%</>}
									</p>
								</>
							)}
						</div>
					</div>
					{original && (
						<p className="listening-cue">{listeningCue(parts[focusIndex], feedback?.source ?? original, target)}</p>
					)}
					{!focusWord ? (
						<p role="status">{review.allPassed
							? `Every scored word reached ${reviewThreshold}% or higher.`
							: "We couldn’t match the scores to the passage. Try reading it again."}</p>
					) : needsTip && (
						<div className="coaching-tip" role="status" aria-atomic="true" aria-busy={feedback?.status === "loading"}>
							{!paired && prompt && <h3>{prompt}</h3>}
							{feedback?.status === "loading" && <p>Getting your pronunciation tip…</p>}
							{tip && <p>{tipText(tip.text)}</p>}
							{!tip && feedback?.status !== "loading" && (
								<p>{guestTrial ? sampleTip(parts[focusIndex], focusWord) : "Listen to the example and try matching it."}</p>
							)}
							{feedback?.status === "limited" && (
								<p>You’ve used today’s 30 feedback requests. You can still replay your recording. New tips are available after midnight UTC.</p>
							)}
							{uploadsEnabled && feedback?.status === "error" && (
								<>
									<p>We couldn’t load your pronunciation tip.</p>
									<button type="button" className="retry-feedback" disabled={status !== "idle"} onClick={() => loadFeedback(focusIndex, feedback.source)}>
										Try again
									</button>
								</>
							)}
						</div>
					)}
					{clips && (
						<WordComparison
							word={parts[focusIndex]}
							wordIndex={focusIndex}
							onComparisonReady={reportComparison}
							take={review.latest.audio}
							first={review.first?.audio}
							clips={clips}
							example={passage.audio}
							slow={slowExamples}
							onSlowChange={onSlowChange}
							disabled={status !== "idle"}
							selectAudio={selectAudio}
						/>
					)}
					{guestTrial && account && (
						<p className="assessment-note">Free check used. Have a beta account?{" "}
							<button type="button" className="retry-feedback" disabled={status !== "idle"} onClick={account.run}>{account.label}</button></p>
					)}
					{nextWord && (
						<button type="button" className="next-practice-word" disabled={status !== "idle" || !hasFeedback}
							onClick={() => selectWord(nextWord.index, true)}>
							Ready to practise <strong>“{parts[nextWord.index]}”</strong>? <span aria-hidden="true">→</span>
						</button>
					)}
				</section>
			)}
		</main>
	)
}

import CoachFox from "./CoachFox"
import { exampleCue } from "./listeningCue"
import type { ListeningTarget } from "./listening"
import "./ListeningCard.css"

type Props = {
    target: ListeningTarget
    parts: string[]
    cue?: string
    playing?: "word" | "phrase"
    loading: boolean
    failed: boolean
    onListen: (kind: "word" | "phrase") => void
    onClose: () => void
}

export default function ListeningCard({ target, parts, cue, playing, loading, failed, onListen, onClose }: Props) {
    const { index, phrase } = target
    const playback = loading ? "Loading…" : "Playing…"
    const word = parts[index]
    const hint = cue ?? exampleCue(word)
    const letters = hint.match(/“([a-z]+)”/i)?.[1]
    const start = letters && letters.length < word.length ? word.toLowerCase().indexOf(letters.toLowerCase()) : -1

    return (
        <section className="listening-card" aria-label="Listening card">
            <div className="listening-intro">
                <CoachFox pose="coaching" />
                <div aria-live="polite" aria-atomic="true">
                    <h2>{start >= 0 && letters ? (
                        <>{word.slice(0, start)}<strong>{word.slice(start, start + letters.length)}</strong>{word.slice(start + letters.length)}</>
                    ) : word}</h2>
                    <p className="listening-hint">{hint}</p>
                </div>
                <button type="button" className="close-listening" onClick={onClose} aria-label="Close listening card">
                    <svg width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor"
                        strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                        <path d="m4 4 10 10M14 4 4 14" />
                    </svg>
                </button>
            </div>
            <div className="listening-actions">
                <button type="button" onClick={() => onListen("word")} aria-label={playing === "word" ? "Stop word" : "Hear word"}>
                    <svg width="19" height="19" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                        <circle cx="10" cy="10" r="9" fill="none" stroke="currentColor" strokeWidth="1.6" />
                        <path d={playing === "word" ? "M7 7h6v6H7Z" : "M8 5.9 14 10l-6 4.1Z"} />
                    </svg>
                    {playing === "word" ? playback : "Hear word"}
                </button>
                {phrase && (
                    <button type="button" onClick={() => onListen("phrase")} aria-label={playing === "phrase" ? "Stop phrase" : "Hear phrase"}>
                        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor"
                            strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
                            <path d="M2.5 8v4M6.3 5v10M10 2v16M13.7 6v8M17.5 8v4" />
                        </svg>
                        {playing === "phrase" ? playback : "Hear phrase"}
                    </button>
                )}
            </div>
            {phrase && (
                <p className="listening-phrase">
                    {parts.slice(phrase.first, index).join("")}<strong>{word}</strong>{parts.slice(index + 1, phrase.last + 1).join("")}
                </p>
            )}
            {failed && <p role="status">Couldn’t play that clip. Try the full example.</p>}
        </section>
    )
}

import { useLanguage } from "../../language"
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
    const { language, ar, t } = useLanguage()
    const { index, phrase } = target
    const playback = loading ? t("Loading…", "جارٍ التحميل…") : t("Playing…", "جارٍ التشغيل…")
    const hearWord = t("Hear word", "اسمع الكلمة")
    const hearPhrase = t("Hear phrase", "اسمع العبارة")
    const word = parts[index]
    const hint = cue ?? exampleCue(word, language)
    const letters = ar ? hint.match(/[a-z]+/i)?.[0] : hint.match(/“([a-z]+)”/i)?.[1]
    const start = letters && letters.length < word.length ? word.toLowerCase().indexOf(letters.toLowerCase()) : -1

    return (
        <section className="listening-card" aria-label={t("Listening card", "بطاقة الاستماع")}>
            <div className="listening-intro">
                <CoachFox pose="coaching" />
                <div aria-live="polite" aria-atomic="true">
                    <h2><bdi lang="en" dir="ltr">{start >= 0 && letters ? (
                        <>{word.slice(0, start)}<strong>{word.slice(start, start + letters.length)}</strong>{word.slice(start + letters.length)}</>
                    ) : word}</bdi></h2>
                    <p className="listening-hint">{hint}</p>
                </div>
                <button type="button" className="close-listening" onClick={onClose} aria-label={t("Close listening card", "إغلاق بطاقة الاستماع")}>
                    <svg width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor"
                        strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                        <path d="m4 4 10 10M14 4 4 14" />
                    </svg>
                </button>
            </div>
            <div className="listening-actions">
                <button type="button" onClick={() => onListen("word")} aria-label={playing === "word" ? t("Stop word", "أوقف نطق الكلمة") : hearWord}>
                    <svg width="19" height="19" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                        <circle cx="10" cy="10" r="9" fill="none" stroke="currentColor" strokeWidth="1.6" />
                        <path d={playing === "word" ? "M7 7h6v6H7Z" : "M8 5.9 14 10l-6 4.1Z"} />
                    </svg>
                    {playing === "word" ? playback : hearWord}
                </button>
                {phrase && (
                    <button type="button" onClick={() => onListen("phrase")} aria-label={playing === "phrase" ? t("Stop phrase", "أوقف نطق العبارة") : hearPhrase}>
                        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor"
                            strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
                            <path d="M2.5 8v4M6.3 5v10M10 2v16M13.7 6v8M17.5 8v4" />
                        </svg>
                        {playing === "phrase" ? playback : hearPhrase}
                    </button>
                )}
            </div>
            {phrase && (
                <p className="listening-phrase" lang="en" dir="ltr">
                    {parts.slice(phrase.first, index).join("")}<strong>{word}</strong>{parts.slice(index + 1, phrase.last + 1).join("")}
                </p>
            )}
            {failed && <p role="status">{t("Couldn’t play that clip. Try the full example.", "تعذّر تشغيل المقطع. جرّب الاستماع إلى المثال كاملًا.")}</p>}
        </section>
    )
}

import { Arrow, Example } from "./Audio"
import { useAudioSelection } from "./useAudioSelection"
import { FocusTitle, FocusWord } from "./FocusWord"
import type { DailyPlan } from "./useDailyPractice"
import { useLanguage } from "../../../language"
import { isolate, lessonTitle, levelName } from "../../../locale"
import "./Pip.css"

function Welcome({ email }: { email?: string | null }) {
    const { t } = useLanguage()
    const hour = new Date().getHours()
    const time = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"
    const first = email?.split(/[.@+_-]/)[0]
    const name = first && /^[a-z]{2,9}$/i.test(first) ? first[0].toUpperCase() + first.slice(1).toLowerCase() : null
    return <div className="pip-welcome">
        <img src="/images/pip-welcome.webp" width="1536" height="1024"
            alt={t("Pip waves from an open book overlooking the hills.", "يلوّح لك بيب من كتاب مفتوح يطلّ على التلال.")} />
        <p data-time={time}>
            {t(`Good ${time}`, hour < 12 ? "صباح الخير" : "مساء الخير")}
            {name ? <>{t(",", "،")}<br /><span dir="ltr" style={{ fontSize: "min(1.09em, " + 65 / name.length + "cqi)" }}>{name}!</span></> : "!"}
        </p>
    </div>
}

// Use the plan's word roles in Arabic so the focus stays the same when switching languages.
function ArabicReason({ words }: { words: DailyPlan["words"] }) {
    const review = words.filter(word => word.kind === "review")
    const fresh = words.find(word => word.kind === "new")
    return <>
        {review.length > 0 && <>راجع نطق {review.map(({ word, wordId }, i) =>
            <span key={wordId}>{i > 0 && " و"}<strong lang="en" dir="ltr">{word}</strong></span>)}. </>}
        {fresh && <>{review.length ? "جرّب الصوت نفسه في كلمة " : "راجع الصوت في كلمة جديدة هي "}
            <strong lang="en" dir="ltr">{fresh.word}</strong>.</>}
    </>
}

type HomeProps = {
    email?: string | null
    plan?: DailyPlan
    openWord: (date: string, wordId: string) => void
    openLesson: (id: number) => void
}

export default function PipHome({ email, plan, openWord, openLesson }: HomeProps) {
    const { ar, language, t } = useLanguage()
    const select = useAudioSelection()
    const welcome = <Welcome email={email} />
    if (!plan) return <section className="pip-home" aria-busy="true">
        {welcome}<p aria-live="polite">{t("Finding today’s practice…", "جارٍ إعداد تدريب اليوم…")}</p>
    </section>

    const { words, passage, phoneme, practiceDate } = plan
    const title = lessonTitle(passage.title, language)
    const next = words.find(word => !word.completed)
    const started = words.some(word => word.completed)
    const finished = started && !next
    const starter = !words.length
    const minutes = words.length === 1 ? 1 : 2
    const start = () => starter ? openLesson(passage.id) : openWord(practiceDate, (next ?? words[0]).wordId)
    return <section aria-label={t("Today’s practice", "تدريب اليوم")} className="pip-home" data-starter={starter || undefined}>
        {welcome}
        <div className="pip-plan">
            <div className="pip-kicker">
                <strong>{t("Today’s focus", "محور تدريب اليوم")}</strong>
                <span>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                        strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="10" /><path d="M12 5v7l5 2" />
                    </svg>
                    {t(`${minutes} min`, minutes === 1 ? "دقيقة واحدة" : "دقيقتان")}
                </span>
            </div>
            <h2>{starter ? title : <FocusTitle sound={phoneme} />}</h2>
            <p className="pip-reason">
                {finished ? t("You’ve practised every word in today’s set. Now try a passage.",
                    "تدرّبت على كل كلمات اليوم. جرّب الآن قراءة نص.")
                    : starter ? t("Listen to the example, then read the passage aloud with CoachFox.",
                        "استمع إلى المثال، ثم اقرأ النص بصوت عالٍ مع مدرّبك الثعلب.")
                    : ar ? <ArabicReason words={words} />
                    : plan.explanation.split(/“([^”]+)”/).map((text, index) =>
                        index % 2 ? <strong key={index} lang="en" dir="ltr">{text}</strong> : text)}
            </p>
            {starter ? <div className="pip-starter">
                <img src={"/images/" + passage.image} alt="" />
                <div><strong>{levelName(passage.difficulty, language)} · {passage.exampleWords.length} {t("words", "كلمة")}</strong>
                    <p dir="ltr" lang="en">{passage.text}</p></div>
            </div> : <ul className="pip-list">
                {words.map(word => <li key={word.wordId}>
                    <Example word={word} select={select} compact />
                    <button type="button" className="pip-word" onClick={() => openWord(practiceDate, word.wordId)}
                        aria-label={t("Practise " + word.word + (word.completed ? ", completed" : ", " + word.kind),
                            `تدرّب على ${isolate(word.word)}، ${word.completed ? "مكتملة" : word.kind === "new" ? "جديدة" : "للمراجعة"}`)}>
                        <b lang="en" dir="ltr" style={{ fontSize: "min(2.3rem, 9.2cqi, " + 85 / word.word.length + "cqi)" }}>
                            <FocusWord word={word.word} sound={phoneme} />
                        </b>
                        <span className={word.completed || word.kind === "new" ? "pip-new" : undefined}>
                            {word.completed ? t("✓ Done", "✓ تمّ") : word.kind === "new" ? t("New", "جديدة") : t("Review", "مراجعة")}
                        </span>
                        <Arrow small />
                    </button>
                </li>)}
            </ul>}
            <button type="button" className="pip-primary" onClick={start}>
                {finished ? t("Practise again", "تدرّب مرة أخرى") : started ? t("Continue practice", "تابع التدريب")
                    : t("Start practice", "ابدأ التدريب")} <Arrow />
            </button>
        </div>
        {!starter && <button type="button" className="pip-passage" onClick={() => openLesson(passage.id)}>
            <img src={"/images/" + passage.image} alt="" />
            <span><strong>{t("Try it in a passage", "تدرّب ضمن نص")}</strong><b>{title}</b></span>
            <Arrow small />
        </button>}
    </section>
}

import { Arrow, Example } from "./Audio"
import { useAudioSelection } from "./useAudioSelection"
import { FocusTitle, FocusWord } from "./FocusWord"
import type { DailyPlan } from "./useDailyPractice"
import "./Pip.css"

function Welcome({ email }: { email?: string | null }) {
    const hour = new Date().getHours()
    const time = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"
    const first = email?.split(/[.@+_-]/)[0]
    const name = first && /^[a-z]{2,9}$/i.test(first) ? first[0].toUpperCase() + first.slice(1).toLowerCase() : null
    return <div className="pip-welcome">
        <img src="/images/pip-welcome.webp" alt="Pip waves from an open book overlooking the hills." width="1536" height="1024" />
        <p data-time={time}>Good {time}{name ? <>,<br /><span style={{ fontSize: "min(1.09em, " + 65 / name.length + "cqi)" }}>{name}!</span></> : "!"}</p>
    </div>
}

type HomeProps = {
    email?: string | null
    plan?: DailyPlan
    openWord: (date: string, wordId: string) => void
    openLesson: (id: number) => void
}

export default function PipHome({ email, plan, openWord, openLesson }: HomeProps) {
    const select = useAudioSelection()
    const welcome = <Welcome email={email} />
    if (!plan) return <section className="pip-home" aria-busy="true">
        {welcome}<p aria-live="polite">Finding today’s practice…</p>
    </section>

    const { words, passage, phoneme, practiceDate } = plan
    const next = words.find(word => !word.completed)
    const started = words.some(word => word.completed)
    const finished = started && !next
    const starter = !words.length
    const minutes = words.length === 1 ? 1 : 2
    const start = () => starter ? openLesson(passage.id) : openWord(practiceDate, (next ?? words[0]).wordId)
    return <section aria-label="Today’s practice" className="pip-home" data-starter={starter || undefined}>
        {welcome}
        <div className="pip-plan">
            <div className="pip-kicker">
                <strong>Today’s focus</strong>
                <span>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                        strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="10" /><path d="M12 5v7l5 2" />
                    </svg>
                    {minutes} min
                </span>
            </div>
            <h2>{starter ? passage.title : <FocusTitle sound={phoneme} />}</h2>
            <p className="pip-reason">
                {finished ? "You’ve practised every word in today’s set. Now try a passage."
                    : starter ? "Listen to the example, then read the passage aloud with CoachFox."
                    : plan.explanation.split(/“([^”]+)”/).map((text, index) =>
                        index % 2 ? <strong key={index}>{text}</strong> : text)}
            </p>
            {starter ? <div className="pip-starter">
                <img src={"/images/" + passage.image} alt="" />
                <div><strong>{passage.difficulty} · {passage.exampleWords.length} words</strong>
                    <p>{passage.text}</p></div>
            </div> : <ul className="pip-list">
                {words.map(word => <li key={word.wordId}>
                    <Example word={word} select={select} compact />
                    <button type="button" className="pip-word" onClick={() => openWord(practiceDate, word.wordId)}
                        aria-label={"Practise " + word.word + (word.completed ? ", completed" : ", " + word.kind)}>
                        <b style={{ fontSize: "min(2.3rem, 9.2cqi, " + 85 / word.word.length + "cqi)" }}>
                            <FocusWord word={word.word} sound={phoneme} />
                        </b>
                        <span className={word.completed || word.kind === "new" ? "pip-new" : undefined}>
                            {word.completed ? "✓ Done" : word.kind === "new" ? "New" : "Review"}
                        </span>
                        <Arrow small />
                    </button>
                </li>)}
            </ul>}
            <button type="button" className="pip-primary" onClick={start}>
                {finished ? "Practise again" : started ? "Continue practice" : "Start practice"} <Arrow />
            </button>
        </div>
        {!starter && <button type="button" className="pip-passage" onClick={() => openLesson(passage.id)}>
            <img src={"/images/" + passage.image} alt="" />
            <span><strong>Try it in a passage</strong><b>{passage.title}</b></span>
            <Arrow small />
        </button>}
    </section>
}

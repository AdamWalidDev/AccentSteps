import CoachFox from "../CoachFox"
import { soundName } from "../coachingSound"
import { nextStep, type PracticeSession, type SoundFocus } from "./practiceSession"
import "./SessionRecap.css"

type Props = {
    session: PracticeSession
    wide: boolean
    onDismiss: () => void
    onStartPractice: (id: number, target?: SoundFocus) => void
}

export default function SessionRecap({ session, wide, onDismiss, onStartPractice }: Props) {
    const { takes, passageIds, improved, focus } = session
    const { passage, target } = nextStep(session)
    const [first, second] = improved
    const sound = soundName(focus?.sound)?.replace("“", "‘").replace("”", "’")
    const count = passageIds.length
    const times = takes === 1 ? "once" : takes === 2 ? "twice" : takes === 3 ? "three times" : `${takes} times`

    return (
        <section className="session-recap" aria-label="Session recap">
            <CoachFox pose={first ? "celebrating" : "resting"} />
            <div className="recap-heading">
                <h2>Nice work today!</h2>
                <span>{count} {count === 1 ? "passage" : "passages"} · {takes} {takes === 1 ? "take" : "takes"}</span>
            </div>
            <p className="recap-progress">
                {first ? (
                    <>
                        <svg width="19" height="19" viewBox="0 0 20 20" aria-hidden="true">
                            <circle cx="10" cy="10" r="9.5" fill="#09804f" />
                            <path d="m5.4 10.1 3.1 3.1 6.1-6.5" stroke="white" fill="none" strokeWidth="2"
                                strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span>You scored higher on <strong>{first}</strong>{second && <> and <strong>{second}</strong></>}.</span>
                    </>
                ) : focus && sound ? (
                    <>You practised the {sound} sound in “{focus.word}”.</>
                ) : count === 1 ? (
                    <>You read “{passage.title}” {times}.</>
                ) : (
                    <>Your last passage was “{passage.title}”.</>
                )}
            </p>
            <div className="recap-next">
                {wide && <span>{target ? `Keep practising the ${sound} sound` : "Return to your passage"}</span>}
                <button type="button" onClick={() => onStartPractice(passage.id, target)}>
                    {target
                        ? wide ? `Try “${target.word}” next` : `Try the ${sound} in “${target.word}”`
                        : `Practise “${passage.title}” again`}
                    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor"
                        strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M2.5 10h14m-5.8-6 6 6-6 6" />
                    </svg>
                </button>
            </div>
            <button type="button" className="recap-close" aria-label="Dismiss recap" onClick={onDismiss}>
                <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor"
                    strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                    <path d="M4.6 4.6 15.4 15.4M4.6 15.4 15.4 4.6" />
                </svg>
            </button>
        </section>
    )
}

import CoachFox from "../CoachFox"
import { soundName } from "../coachingSound"
import { nextStep, type PracticeSession, type SoundFocus } from "./practiceSession"
import { useLanguage } from "../../../language"
import { isolate, lessonTitle } from "../../../locale"
import "./SessionRecap.css"

type Props = {
    session: PracticeSession
    wide: boolean
    onDismiss: () => void
    onStartPractice: (id: number, target?: SoundFocus) => void
}

export default function SessionRecap({ session, wide, onDismiss, onStartPractice }: Props) {
    const { language, t } = useLanguage()
    const { takes, passageIds, improved, focus } = session
    const { passage, target } = nextStep(session)
    const title = lessonTitle(passage.title, language)
    const [first, second] = improved
    const sound = soundName(focus?.sound, language)?.replace("“", "‘").replace("”", "’")
    const count = passageIds.length
    const times = takes === 1 ? "once" : takes === 2 ? "twice" : takes === 3 ? "three times" : `${takes} times`

    return (
        <section className="session-recap" aria-label={t("Session recap", "ملخّص التدريب")}>
            <CoachFox pose={first ? "celebrating" : "resting"} />
            <div className="recap-heading">
                <h2>{t("Nice work today!", "أحسنت اليوم!")}</h2>
                <span>{t(`${count} ${count === 1 ? "passage" : "passages"} · ${takes} ${takes === 1 ? "take" : "takes"}`,
                    `عدد النصوص: ${count} · عدد المحاولات: ${takes}`)}</span>
            </div>
            <p className="recap-progress">
                {first ? (
                    <>
                        <svg width="19" height="19" viewBox="0 0 20 20" aria-hidden="true">
                            <circle cx="10" cy="10" r="9.5" fill="#09804f" />
                            <path d="m5.4 10.1 3.1 3.1 6.1-6.5" stroke="white" fill="none" strokeWidth="2"
                                strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span>{t("You scored higher on ", "تحسّن نطقك في ")}<strong lang="en" dir="ltr">{first}</strong>
                            {second && <>{t(" and ", " و")}<strong lang="en" dir="ltr">{second}</strong></>}.</span>
                    </>
                ) : focus && sound ? (
                    t(`You practised the ${sound} sound in “${focus.word}”.`,
                        `تدرّبت على صوت ${sound} في كلمة ${isolate(focus.word)}.`)
                ) : count === 1 ? (
                    t(`You read “${title}” ${times}.`, `تدرّبت على قراءة نص «${title}».`)
                ) : (
                    t(`Your last passage was “${title}”.`, `آخر نص قرأته هو «${title}».`)
                )}
            </p>
            <div className="recap-next">
                {wide && <span>{target ? t(`Keep practising the ${sound} sound`, `واصل التدرّب على صوت ${sound}`)
                    : t("Return to your passage", "عُد إلى النص")}</span>}
                <button type="button" onClick={() => onStartPractice(passage.id, target)}>
                    {target
                        ? wide ? t(`Try “${target.word}” next`, `جرّب الآن كلمة ${isolate(target.word)}`)
                            : t(`Try the ${sound} in “${target.word}”`, `جرّب صوت ${sound} في كلمة ${isolate(target.word)}`)
                        : t(`Practise “${title}” again`, `تدرّب على «${title}» مرة أخرى`)}
                    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor"
                        strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M2.5 10h14m-5.8-6 6 6-6 6" />
                    </svg>
                </button>
            </div>
            <button type="button" className="recap-close" aria-label={t("Dismiss recap", "إخفاء الملخّص")} onClick={onDismiss}>
                <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor"
                    strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                    <path d="M4.6 4.6 15.4 15.4M4.6 15.4 15.4 4.6" />
                </svg>
            </button>
        </section>
    )
}

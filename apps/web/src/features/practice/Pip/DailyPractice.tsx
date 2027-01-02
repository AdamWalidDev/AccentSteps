import { useLayoutEffect, useRef, useState } from "react"
import { articulationCue, exampleCue } from "../listeningCue"
import { soundName } from "../coachingSound"
import DiscardDialog from "../DiscardDialog"
import PassageRecorder, { type WordControls } from "../PassageRecorder"
import { MicrophoneIcon, RecordingTimer } from "../RecorderControl"
import { maxRecordingSeconds } from "../recording"
import { useClipPlayer } from "../useClip"
import type { PracticeNavigation } from "../usePracticeNavigation"
import Waveform from "../Waveform"
import { Arrow, Example, PlayIcon } from "./Audio"
import { useAudioSelection } from "./useAudioSelection"
import { FocusWord } from "./FocusWord"
import type { DailyPlan, DailyWord } from "./useDailyPractice"
import { useLanguage } from "../../../language"
import { LanguagePicker } from "../../../LanguagePicker"

function Phrase({ word }: { word: DailyWord }) {
    let index = word.exampleWordIndex
    for (const phrase of word.phrases) {
        const parts = phrase.split(" ")
        if (index < parts.length) return <p className="pip-phrase" lang="en" dir="ltr">
            {parts.slice(0, index).join(" ")} <strong>{parts[index]}</strong> {parts.slice(index + 1).join(" ")}
        </p>
        index -= parts.length
    }
    return null
}

function Cue({ word, sound }: { word: string; sound: string | null }) {
    const { ar, language, t } = useLanguage()
    const name = soundName(sound ?? undefined, language)
    if (sound === "θ") return <aside className="pip-cue pip-air">
        <h2>{t("Feel the air", "اشعر بالهواء")}</h2>
        {ar ? <p>ضع طرف لسانك برفق بين أسنانك. دع الهواء يمرّ عند نطق <bdi lang="en">th</bdi> في كلمة <bdi lang="en">{word}</bdi>.</p>
            : <p>Rest your tongue lightly between your teeth. Let air flow {/^th/i.test(word)
                ? "as you start “" + word + "”." : "through the ‘th’ in “" + word + "”."}</p>}
    </aside>
    return <aside className="pip-cue">
        <h2>{sound === "ð" ? t("Feel the buzz", "اشعر بالاهتزاز")
            : name ? t(`Try the ${name} sound`, `جرّب صوت ${name}`) : t("Listen closely", "استمع جيدًا")}</h2>
        <p>{articulationCue(sound ?? undefined, language) ?? exampleCue(word, language)}</p>
    </aside>
}

type SelectAudio = ReturnType<typeof useAudioSelection>

function YourTake({ audio, select, disabled }: { audio: Blob; select: SelectAudio; disabled: boolean }) {
    const { t } = useLanguage()
    const player = useClipPlayer(audio, select)
    return <div className="pip-track pip-take">
        <audio {...player.audioProps} />
        <button type="button" className="pip-listen" disabled={disabled || player.failed} onClick={player.toggle}
            aria-label={player.playing ? t("Pause your take", "أوقف تسجيلك مؤقتًا") : t("Play your take", "استمع إلى تسجيلك")}>
            <PlayIcon playing={player.playing} unavailable={player.failed} />
        </button>
        <strong>{t("Your take", "تسجيلك")}</strong>
        {player.failed ? <small>{t("Playback unavailable", "تعذّر التشغيل")}</small>
            : <Waveform compact audioBlob={audio} progress={0} />}
    </div>
}

type Props = {
    navigation: PracticeNavigation
    plan: DailyPlan
    initialWord: string
    onComplete: (word: DailyWord) => void
    saveError: string
    slow: boolean
    onSlowChange: (slow: boolean) => void
}

export default function DailyPractice({ navigation, plan, initialWord, onComplete, saveError, slow, onSlowChange }: Props) {
    const { t } = useLanguage()
    const { words, phoneme } = plan
    const [index, setIndex] = useState(() => Math.max(0, words.findIndex(word => word.wordId === initialWord)))
    const word = words[index]
    const { status, discard } = navigation
    const idle = status === "idle"
    const recording = status === "recording"
    const select = useAudioSelection()
    const heading = useRef<HTMLHeadingElement>(null)

    useLayoutEffect(() => {
        heading.current?.focus({ preventScroll: true })
        window.scrollTo(0, 0)
    }, [index])

    function renderWord(controls: WordControls) {
        const { audio, notice, settling } = controls
        return <>
            <section className="pip-tracks" aria-label={t("Listen and compare", "استمع وقارن")}>
                <div className="pip-track">
                    <Example word={word} select={select} slow={slow} disabled={!idle} />
                    <select dir="ltr" aria-label={t("Example speed", "سرعة المثال")} value={slow ? "slow" : "normal"} disabled={!idle}
                        onChange={event => onSlowChange(event.target.value === "slow")}>
                        <option value="normal">1×</option><option value="slow">0.75×</option>
                    </select>
                </div>
                {recording ? <RecordingTimer maxSeconds={maxRecordingSeconds} />
                    : audio && <YourTake audio={audio} select={select} disabled={!idle} />}
            </section>
            <Cue word={word.word} sound={phoneme} />
            <div className="pip-actions">
                {recording ? <>
                    <button className="pip-primary" type="button" onClick={controls.stop}>{t("Stop recording", "أوقف التسجيل")}</button>
                    <button className="pip-next" type="button" onClick={controls.cancel}>{t("Cancel", "إلغاء")}</button>
                </> : <>
                    <button className="pip-primary" type="button" disabled={!idle || settling}
                        onClick={controls.start}><MicrophoneIcon />
                        {status === "starting" ? t("Starting…", "جارٍ البدء…")
                            : status === "stopping" ? t("Preparing playback…", "جارٍ تجهيز التسجيل…")
                            : audio ? t("Try again", "حاول مرة أخرى") : t("Start recording", "ابدأ التسجيل")}
                    </button>
                    {idle && notice && <p role="status">{notice}</p>}
                    {controls.checkButton}
                    <button type="button" className="pip-next" disabled={!idle || settling}
                        onClick={() => index + 1 < words.length ? setIndex(index + 1) : navigation.lessons()}>
                        {index + 1 < words.length ? t("Next word", "الكلمة التالية") : t("Finish practice", "إنهاء التدريب")} <Arrow />
                    </button>
                </>}
                {saveError && <p role="status">{saveError}</p>}
                <p className="pip-privacy">
                    {t("We save which words you practise. Your audio stays here unless you choose ",
                        "نحفظ الكلمات التي تتدرّب عليها. يبقى تسجيلك في المتصفح ما لم تضغط على ")}
                    <strong>{t("Check pronunciation", "قيّم نطقي")}</strong>
                    {t(" to send it to ", " لإرساله إلى ")}<bdi lang="en">Microsoft Azure Speech</bdi>.
                </p>
            </div>
        </>
    }

    return <main className="pip-practice">
        <header>
            <button type="button" aria-label={t("Back to today’s practice", "العودة إلى تدريب اليوم")} disabled={!idle && !recording}
                onClick={navigation.lessons}><Arrow /></button>
            <h1>{t("Daily practice", "التدريب اليومي")}</h1>
            <LanguagePicker disabled={!idle} />
        </header>
        <div className="pip-progress" aria-hidden="true">
            {words.map((item, i) => <span key={item.wordId} data-current={i === index || undefined}
                data-done={item.completed || undefined} />)}
        </div>
        <div className="pip-target">
            <p>{t(`Word ${index + 1} of ${words.length}`, `الكلمة ${index + 1} من ${words.length}`)}</p>
            <h2 lang="en" dir="ltr" ref={heading} tabIndex={-1} aria-label={word.word}
                style={{ fontSize: "min(6rem, " + Math.min(24, 143 / word.word.length) + "cqi)" }}>
                <FocusWord word={word.word} sound={phoneme} />
            </h2>
            <Phrase word={word} />
        </div>
        <DiscardDialog discard={discard} word />
        <PassageRecorder key={word.wordId} passage={word.word} uploadsEnabled guestTrial={false} hasFeedback={false}
            mobileReview={false} renderWord={renderWord} selectAudio={select} status={status}
            onStatusChange={navigation.onStatusChange} onTakeCaptured={timedOut => {
                if (!timedOut) onComplete(word)
            }} />
    </main>
}

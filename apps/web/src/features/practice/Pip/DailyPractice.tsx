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

function Phrase({ word }: { word: DailyWord }) {
    let index = word.exampleWordIndex
    for (const phrase of word.phrases) {
        const parts = phrase.split(" ")
        if (index < parts.length) return <p className="pip-phrase">
            {parts.slice(0, index).join(" ")} <strong>{parts[index]}</strong> {parts.slice(index + 1).join(" ")}
        </p>
        index -= parts.length
    }
    return null
}

function Cue({ word, sound }: { word: string; sound: string | null }) {
    const name = soundName(sound ?? undefined)
    if (sound === "θ") return <aside className="pip-cue pip-air">
        <h2>Feel the air</h2>
        <p>Rest your tongue lightly between your teeth. Let air flow {/^th/i.test(word)
            ? "as you start “" + word + "”." : "through the ‘th’ in “" + word + "”."}</p>
    </aside>
    return <aside className="pip-cue">
        <h2>{sound === "ð" ? "Feel the buzz" : name ? "Try the " + name + " sound" : "Listen closely"}</h2>
        <p>{articulationCue(sound ?? undefined) ?? exampleCue(word)}</p>
    </aside>
}

type SelectAudio = ReturnType<typeof useAudioSelection>

function YourTake({ audio, select, disabled }: { audio: Blob; select: SelectAudio; disabled: boolean }) {
    const player = useClipPlayer(audio, select)
    return <div className="pip-track pip-take">
        <audio {...player.audioProps} />
        <button type="button" className="pip-listen" disabled={disabled || player.failed} onClick={player.toggle}
            aria-label={player.playing ? "Pause your take" : "Play your take"}>
            <PlayIcon playing={player.playing} unavailable={player.failed} />
        </button>
        <strong>Your take</strong>
        {player.failed ? <small>Playback unavailable</small>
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
            <section className="pip-tracks" aria-label="Listen and compare">
                <div className="pip-track">
                    <Example word={word} select={select} slow={slow} disabled={!idle} />
                    <select aria-label="Example speed" value={slow ? "slow" : "normal"} disabled={!idle}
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
                    <button className="pip-primary" type="button" onClick={controls.stop}>Stop recording</button>
                    <button className="pip-next" type="button" onClick={controls.cancel}>Cancel</button>
                </> : <>
                    <button className="pip-primary" type="button" disabled={!idle || settling}
                        onClick={controls.start}><MicrophoneIcon />
                        {status === "starting" ? "Starting…" : status === "stopping" ? "Preparing playback…"
                            : audio ? "Try again" : "Start recording"}
                    </button>
                    {idle && notice && <p role="status">{notice}</p>}
                    {controls.checkButton}
                    <button type="button" className="pip-next" disabled={!idle || settling}
                        onClick={() => index + 1 < words.length ? setIndex(index + 1) : navigation.lessons()}>
                        {index + 1 < words.length ? "Next word" : "Finish practice"} <Arrow />
                    </button>
                </>}
                {saveError && <p role="status">{saveError}</p>}
                <p className="pip-privacy">We save which words you practise. Your audio stays here unless you choose
                    {" "}<strong>Check pronunciation</strong> to send it to Microsoft Azure Speech.</p>
            </div>
        </>
    }

    return <main className="pip-practice">
        <header>
            <button type="button" aria-label="Back to today’s practice" disabled={!idle && !recording}
                onClick={navigation.lessons}><Arrow /></button>
            <h1>Daily practice</h1>
        </header>
        <div className="pip-progress" aria-hidden="true">
            {words.map((item, i) => <span key={item.wordId} data-current={i === index || undefined}
                data-done={item.completed || undefined} />)}
        </div>
        <div className="pip-target">
            <p>Word {index + 1} of {words.length}</p>
            <h2 ref={heading} tabIndex={-1} aria-label={word.word}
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

import type { useAudioSelection } from "./useAudioSelection"
import { useClip, useClipPlayer } from "../useClip"
import { WaveformGraphic } from "../Waveform"
import type { DailyWord } from "./useDailyPractice"
import { useLanguage } from "../../../language"
import { isolate } from "../../../locale"

type Selection = ReturnType<typeof useAudioSelection>

export function Example({ word, select, slow = false, compact = false, disabled = false }: {
    word: DailyWord; select: Selection; slow?: boolean; compact?: boolean; disabled?: boolean
}) {
    const { t } = useLanguage()
    const clip = useClip(word.audio, word.timing)
    const player = useClipPlayer(clip?.wav, select, "example", slow)
    const unavailable = clip === null || player.failed
    const label = compact ? t(word.word, isolate(word.word)) : t("example", "المثال")
    return <>
        <audio {...player.audioProps} />
        <button type="button" className="pip-listen" disabled={disabled || !clip || unavailable}
            aria-label={unavailable ? t("Example unavailable for " + word.word, "المثال غير متاح لكلمة " + isolate(word.word))
                : (player.playing ? t("Pause ", "إيقاف مؤقت لنطق ") : t("Play ", "استمع إلى ")) + label}
            onClick={player.toggle}>
            <PlayIcon playing={player.playing} speaker={compact} unavailable={unavailable} />
        </button>
        {!compact && <>
            <strong>{t("Example", "المثال")}</strong>
            {clip && !unavailable ? <WaveformGraphic bars={clip.bars} progress={0} color="currentColor" />
                : <small>{unavailable ? t("Unavailable", "غير متاح") : t("Loading…", "جارٍ التحميل…")}</small>}
        </>}
    </>
}

export function PlayIcon({ playing, speaker, unavailable }: {
    playing: boolean; speaker?: boolean; unavailable?: boolean
}) {
    return <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        {unavailable ? <path d="M5 5l14 14m0-14L5 19" stroke="currentColor" strokeWidth="2" />
            : playing ? <path d="M5 4h5v16H5zm9 0h5v16h-5z" />
            : speaker ? <>
                <path d="M2 9a1 1 0 0 1 1-1h4l5-4v16l-5-4H3a1 1 0 0 1-1-1z" />
                <path d="M15.5 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </> : <path d="M6 4q0-2 2-1l13 8q1 1 0 2L8 21q-2 1-2-1z" />}
    </svg>
}

export function Arrow({ small = false }: { small?: boolean }) {
    return <svg className="pip-arrow" width={small ? 20 : 24} height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={small ? "m9 5 7 7-7 7" : "M3 12h17m-7-7 7 7-7 7"} />
    </svg>
}

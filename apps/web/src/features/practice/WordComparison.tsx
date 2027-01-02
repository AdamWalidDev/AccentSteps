import { useLanguage } from "../../language"
import { useEffect, useId, useMemo, useRef, type RefObject } from "react"
import { isolate } from "../../locale"
import ExampleSpeed, { type ExampleSpeedProps } from "./ExampleSpeed"
import { useClip, useClipPlayer } from "./useClip"
import { joinTakes } from "./wordAudio"
import type { comparisonClips } from "./comparisonClips"

type Controls = {
    disabled: boolean
    selectAudio: (player: HTMLAudioElement) => void
}

type ComparisonControls = Controls & ExampleSpeedProps & {
    onComparisonReady: () => void
}

type WordComparisonProps = ComparisonControls & {
    word: string
    wordIndex: number
    first?: Blob
    take: Blob
    example: string
    clips: ReturnType<typeof comparisonClips>
}

type Clip = ReturnType<typeof useClip>
type WordPlayerProps = Controls & {
    label: "You" | "First take" | "Latest take" | "Example"
    text: string
    clip: Clip
    speed?: ExampleSpeedProps
    sequence?: RefObject<HTMLAudioElement | null>
    offset?: number
}

const arabicLabel = {
    "You": "صوتك",
    "First take": "المحاولة الأولى",
    "Latest take": "آخر محاولة",
    "Example": "المثال",
}

function WordPlayer({ label, text, clip, selectAudio, disabled, speed, sequence, offset = 0 }: WordPlayerProps) {
    const { t } = useLanguage()
    const { audioProps, toggle, playing, failed } = useClipPlayer(
        clip?.wav, selectAudio, label === "Example" ? "example" : undefined, speed?.slow,
    )
    const player = audioProps.ref
    const waveId = useId()
    const progress = useRef<SVGUseElement>(null)
    const description = label === "You" ? "your recording" : label === "Example" ? "the example" : label.toLowerCase()

    useEffect(() => {
        const element = sequence ? sequence.current : player.current
        const wave = progress.current
        if ((!playing && !sequence) || !element || !wave || !clip ||
            window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
        let frame: number
        const draw = () => {
            const position = Math.max(0, Math.min(1, (element.currentTime - offset) / clip.duration))
            wave.style.clipPath = `inset(0 ${100 * (1 - position)}% 0 0)`
            frame = requestAnimationFrame(draw)
        }
        draw()
        return () => {
            cancelAnimationFrame(frame)
            wave.style.clipPath = ""
        }
    }, [playing, player, sequence, offset, clip])

    return (
        <div className="word-player">
            <audio {...audioProps} />
            <button type="button" className="play-word" data-playing={playing || !!sequence} onClick={toggle}
                disabled={disabled || !clip || failed}
                aria-label={t(`${playing ? "Stop" : "Play"} ${description} of “${text}”`,
                    `${playing ? "إيقاف" : "تشغيل"} ${arabicLabel[label]} عند نطق «${isolate(text)}»`)}>
                <svg className="word-play-icon" width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
                    <circle cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" strokeWidth="2" />
                    {playing
                        ? <rect x="11" y="11" width="10" height="10" rx="1" fill="currentColor" />
                        : <path d="M12 9.5 23 16 12 22.5Z" fill="currentColor" />}
                </svg>
                {t(label, arabicLabel[label])}
                {clip && (
                    <svg className="word-waveform" viewBox="0 0 150 40" preserveAspectRatio="none" aria-hidden="true">
                        <g>
                            <g id={waveId}>
                                {clip.bars.map((height, i) => (
                                    <rect key={i} x={i * 5} y={(40 - height) / 2} width="3" height={height} rx="1.5" />
                                ))}
                            </g>
                        </g>
                        <use ref={progress} href={`#${waveId}`} />
                    </svg>
                )}
            </button>
            {speed && <ExampleSpeed {...speed} disabled={disabled || !clip || failed} />}
            {(clip === null || failed) && (
                <p role="status">{speed ? t("Example unavailable.", "المثال غير متاح.")
                    : t(`Couldn’t isolate ${description}.`, "تعذّر فصل هذا المقطع من تسجيلك.")}</p>
            )}
        </div>
    )
}

type PlayersProps = ComparisonControls & {
    first?: Clip
    latest: Clip
    example: Clip
    word: string
    prefix: string
    suffix: string
    paired: boolean
}

function Players({ first, latest, example, word, prefix, suffix, paired, slow, onSlowChange,
    onComparisonReady, ...controls }: PlayersProps) {
    const { t } = useLanguage()
    const both = useMemo(() => first && latest ? joinTakes(first, latest) : null, [first, latest])
    const { audioProps, playing, toggle, failed } = useClipPlayer(both?.wav, controls.selectAudio, "comparison")
    const sequence = playing ? audioProps.ref : undefined
    const text = prefix + word + suffix
    const phrase = !!(prefix || suffix)
    const canPlayBoth = paired && !!both && !controls.disabled && !failed

    useEffect(() => {
        if (canPlayBoth) onComparisonReady()
    }, [canPlayBoth, onComparisonReady])

    return (
        <section className="word-comparison" aria-label={phrase ? t("Compare the phrase", "قارن نطق العبارة") : t("Compare the word", "قارن نطق الكلمة")}>
            {paired
                ? <p className="comparison-phrase" lang="en" dir="ltr">{prefix}<mark>{word}</mark>{suffix}</p>
                : <h3>{t("Compare the word", "قارن نطق الكلمة")}</h3>}
            {paired && <WordPlayer {...controls} label="First take" text={text} clip={first} sequence={sequence} />}
            <WordPlayer {...controls} label={paired ? "Latest take" : "You"} text={text} clip={latest}
                sequence={sequence} offset={both?.latestStart} />
            <WordPlayer {...controls} label="Example" text={text} clip={example} speed={{ slow, onSlowChange }} />
            {paired && (
                <div className="play-both-row">
                    <audio {...audioProps} />
                    <button type="button" className="play-both" disabled={!canPlayBoth}
                        onClick={toggle}>
                        <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                            {playing ? <rect x="4" y="4" width="12" height="12" rx="2" /> : <path d="M5 3 17 10 5 17Z" />}
                        </svg>
                        {playing ? t("Stop both", "إيقاف التسجيلين") : t("Play both", "تشغيل التسجيلين")}
                    </button>
                    {failed && <p role="status">{t("Play each take separately.", "شغّل كل تسجيل على حدة.")}</p>}
                </div>
            )}
        </section>
    )
}

export default function WordComparison({ wordIndex, first, take, example, clips, ...props }: WordComparisonProps) {
    const original = useClip(first, clips.first)
    const latest = useClip(take, clips.latest)
    const model = useClip(example, clips.example)

    return <Players key={wordIndex} {...props} prefix={clips.prefix} suffix={clips.suffix}
        first={original} latest={latest} example={model} paired={!!clips.first} />
}

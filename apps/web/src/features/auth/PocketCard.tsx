import { LanguagePicker } from "../../LanguagePicker"
import { useLanguage } from "../../language"
import { useEffect, useRef, useState, type ReactNode } from "react"
import CoachFox from "../practice/CoachFox"
import "./PocketLogin.css"

type Props = {
    title: string
    phase: "idle" | "pending" | "success" | "error"
    children: ReactNode
}

export default function PocketCard({ title, phase, children }: Props) {
    const { t } = useLanguage()
    const heading = useRef<HTMLHeadingElement>(null)
    const [focus, setFocus] = useState<"email" | "password" | null>(null)
    const [gaze, setGaze] = useState(0)

    useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [])

    function follow(target: EventTarget) {
        if (target instanceof HTMLInputElement && target.type === "email") {
            setFocus("email")
            setGaze(Math.min(5, -5 + target.value.length * .45))
        } else {
            setFocus(target instanceof Element && target.closest(".pocket-password") ? "password" : null)
        }
    }

    const pose = phase === "success" ? "celebrating" : phase === "pending" ? "thinking"
        : focus === "password" ? "privacy" : focus === "email" ? "tracking"
        : phase === "error" ? "concerned" : "resting"

    return (
        <main className="pocket-login">
            <section className="pocket-card" aria-labelledby="pocket-title"
                onFocus={event => follow(event.target)} onInput={event => follow(event.target)}
                onBlur={() => setFocus(null)}>
                <header className="pocket-header">
                    <img src="/images/accentsteps-wordmark.svg" alt="AccentSteps" width="184" height="32" />
                    <span>{t("Beta", "تجريبي")}</span>
                    <LanguagePicker disabled={phase === "pending" || phase === "success"} />
                </header>
                <div className="pocket-stage" aria-hidden="true">
                    <CoachFox pose={pose} pocket gaze={gaze} />
                </div>
                <h1 id="pocket-title" ref={heading} tabIndex={-1}>{title}</h1>
                {children}
            </section>
        </main>
    )
}

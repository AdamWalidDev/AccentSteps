import { useEffect, useRef, useState, type FormEvent } from "react"
import { login, type CurrentUser } from "./auth"
import CoachFox from "../practice/CoachFox"
import "./PocketLogin.css"

type LoginFormProps = {
    initialEmail?: string
    checkingSession?: boolean
    sessionError?: string
    onLogin: (user: CurrentUser) => void
    onBrowse: () => void
}

export default function LoginForm({ initialEmail, checkingSession, sessionError, onLogin, onBrowse }: LoginFormProps) {
    const [focus, setFocus] = useState<"email" | "password" | null>(null)
    const [gaze, setGaze] = useState(0)
    const [revealed, setRevealed] = useState(false)
    const [phase, setPhase] = useState<"idle" | "pending" | "success" | "error">("idle")
    const [error, setError] = useState("")
    const active = useRef(true)
    const submitting = useRef(false)
    const celebration = useRef<number | undefined>(undefined)
    const heading = useRef<HTMLHeadingElement>(null)
    const busy = phase === "pending" || phase === "success"

    useEffect(() => {
        active.current = true
        heading.current?.focus()
        return () => {
            active.current = false
            window.clearTimeout(celebration.current)
        }
    }, [])

    function clearFailure() {
        if (phase === "error") {
            setPhase("idle")
            setError("")
        }
    }

    function track(input: HTMLInputElement) {
        setFocus("email")
        // Email inputs do not expose selectionStart on every browser.
        // Follow typing without retaining the address or any password.
        setGaze(Math.min(5, -5 + input.value.length * .45))
    }

    async function signIn(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (checkingSession || submitting.current) return
        submitting.current = true
        const data = new FormData(event.currentTarget)
        setError("")
        setRevealed(false)
        setPhase("pending")
        try {
            const current = await login(String(data.get("email") ?? ""), String(data.get("password") ?? ""))
            if (!active.current) return
            setPhase("success")
            // Celebrate only a confirmed session; don't delay reduced-motion users.
            if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) onLogin(current)
            else celebration.current = window.setTimeout(() => onLogin(current), 650)
        } catch {
            if (!active.current) return
            submitting.current = false
            setPhase("error")
            setError("Couldn’t sign in. Check your email and password or try again later.")
        }
    }

    const pose = phase === "success" ? "celebrating" : phase === "pending" ? "thinking"
        : focus === "password" ? "privacy" : focus === "email" ? "tracking"
        : phase === "error" ? "concerned" : "resting"

    return (
        <main className="pocket-login">
            <section className="pocket-card" aria-labelledby="pocket-title">
                <header className="pocket-header">
                    <img src="/images/accentsteps-wordmark.svg" alt="AccentSteps" width="184" height="32" />
                    <span>Beta</span>
                </header>
                <div className="pocket-stage" aria-hidden="true">
                    <CoachFox pose={pose} pocket gaze={gaze} />
                </div>
                <h1 id="pocket-title" ref={heading} tabIndex={-1}>Welcome back</h1>
                <p className="pocket-intro">Sign in to get pronunciation feedback.</p>
                <form onSubmit={signIn} onInput={clearFailure} aria-label="Sign in" aria-busy={busy || checkingSession}>
                    <label htmlFor="pocket-email">Email</label>
                    <input id="pocket-email" name="email" type="email" autoComplete="username"
                        defaultValue={initialEmail} placeholder="you@example.com" required disabled={busy || checkingSession}
                        onFocus={e => track(e.currentTarget)} onChange={e => track(e.currentTarget)}
                        onBlur={() => setFocus(null)} />
                    <label htmlFor="pocket-password">Password</label>
                    <div className="pocket-password" onFocus={() => setFocus("password")}
                        onBlur={e => {
                            if (e.currentTarget.contains(e.relatedTarget)) return
                            setRevealed(false)
                            setFocus(null)
                        }}>
                        <input id="pocket-password" name="password" type={revealed ? "text" : "password"}
                            autoComplete="current-password" placeholder="Your password" required disabled={busy || checkingSession} />
                        <button type="button" className="pocket-eye" aria-label={revealed ? "Hide password" : "Show password"}
                            disabled={busy || checkingSession}
                            onMouseDown={event => {
                                // Safari does not always focus a clicked button.
                                event.preventDefault()
                                event.currentTarget.focus()
                            }}
                            onClick={() => setRevealed(value => !value)}>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                                <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" /><circle cx="12" cy="12" r="3" />
                                {revealed && <path d="M3 3L21 21" />}
                            </svg>
                        </button>
                    </div>
                    <div className="pocket-message">
                        <p role="alert">{!busy && (error || sessionError)}</p>
                        <p role="status">{checkingSession ? "Checking your session…" : phase === "success" ? "You’re in!" : ""}</p>
                    </div>
                    <button className="pocket-submit" type="submit" disabled={busy || checkingSession}>
                        {phase === "success" ? "Signed in!" : phase === "pending" ? "Signing in…" : "Sign in"}
                    </button>
                </form>
                <button className="pocket-browse" type="button" disabled={busy} onClick={onBrowse}>Browse lessons</button>
                <p className="pocket-hint">Try lessons and practise without an account. Feedback is available to invited beta testers.</p>
            </section>
        </main>
    )
}

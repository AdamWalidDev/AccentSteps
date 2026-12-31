import { useEffect, useRef, useState, type FormEvent } from "react"
import { login, type CurrentUser } from "./auth"
import PocketCard from "./PocketCard"
import PocketPassword from "./PocketPassword"

type LoginFormProps = {
    initialEmail?: string
    checkingSession?: boolean
    sessionError?: string
    onLogin: (user: CurrentUser) => void
    onBrowse: () => void
    onTrial: () => void
}

export default function LoginForm({ initialEmail, checkingSession, sessionError, onLogin, onBrowse, onTrial }: LoginFormProps) {
    const [phase, setPhase] = useState<"idle" | "pending" | "success" | "error">("idle")
    const [error, setError] = useState("")
    const active = useRef(true)
    const submitting = useRef(false)
    const celebration = useRef<number | undefined>(undefined)
    const busy = phase === "pending" || phase === "success"

    useEffect(() => {
        active.current = true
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

    async function signIn(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (checkingSession || submitting.current) return
        submitting.current = true
        const data = new FormData(event.currentTarget)
        setError("")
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

    return (
        <PocketCard title="Welcome back" phase={phase}>
            <p className="pocket-intro">Sign in with your beta account or try a free check.</p>
            <form className="pocket-signin" onSubmit={signIn} onInput={clearFailure} aria-label="Sign in" aria-busy={busy || checkingSession}>
                <label htmlFor="pocket-email">Email</label>
                <input id="pocket-email" name="email" type="email" autoComplete="username"
                    defaultValue={initialEmail} placeholder="you@example.com" required disabled={busy || checkingSession} />
                <PocketPassword name="password" label="Password" disabled={busy || !!checkingSession} />
                <div className="pocket-message">
                    <p role="alert">{!busy && (error || sessionError)}</p>
                    <p role="status">{checkingSession ? "Checking your session…" : phase === "success" ? "You’re in!" : ""}</p>
                </div>
                <button className="pocket-submit" type="submit" disabled={busy || checkingSession}>
                    {phase === "success" ? "Signed in!" : phase === "pending" ? "Signing in…" : "Sign in"}
                </button>
            </form>
            <button className="pocket-trial" type="button" disabled={busy} onClick={onTrial}>Try a free pronunciation check</button>
            <button className="pocket-browse" type="button" disabled={busy} onClick={onBrowse}>Browse lessons</button>
            <p className="pocket-hint">No account needed. Record as often as you like and check one sample for free.</p>
        </PocketCard>
    )
}

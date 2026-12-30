import { useEffect, useRef, useState, type FormEvent } from "react"
import { login, type CurrentUser } from "./auth"
import { acceptInvitation, InvitationError, previewInvitation, type Invitation } from "./invitations"
import PocketCard from "./PocketCard"
import PocketPassword from "./PocketPassword"

type PasswordSetupProps = {
    invite: Invitation
    signedIn: boolean
    checkingSession: boolean
    sessionError: string
    onLogin: (user: CurrentUser) => void
    onDone: (email: string) => void
}

export default function PasswordSetup({
    invite, signedIn, checkingSession, sessionError, onLogin, onDone,
}: PasswordSetupProps) {
    // Null means the tester chooses the email. Addressed invitations stay bound.
    const [email, setEmail] = useState<string | null>()
    const [error, setError] = useState("")
    const [step, setStep] = useState<"form" | "saving" | "signing" | "success" | "manual">("form")
    const [createdEmail, setCreatedEmail] = useState("")
    const active = useRef(false)
    const submitting = useRef(false)
    const timer = useRef<number | undefined>(undefined)
    const busy = step === "saving" || step === "signing" || step === "success"
    const checking = checkingSession || (email === undefined && !error && !sessionError && !signedIn)

    useEffect(() => {
        active.current = true
        const controller = new AbortController()
        previewInvitation(invite, controller.signal)
            .then(address => {
                if (!controller.signal.aborted) setEmail(address)
            })
            .catch(error => {
                if (!controller.signal.aborted)
                    setError(error instanceof InvitationError ? error.message : "Couldn’t check your invitation. Reopen the link to try again.")
            })
        return () => {
            active.current = false
            controller.abort()
            window.clearTimeout(timer.current)
        }
    }, [invite])

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (submitting.current || checking || signedIn || sessionError || email === undefined) return
        const form = event.currentTarget
        const data = new FormData(form)
        const address = email ?? String(data.get("username") ?? "").trim()
        const password = String(data.get("password"))
        if (password !== data.get("confirm")) {
            setError("The passwords don’t match. Please check both entries.")
            return
        }

        submitting.current = true
        setError("")
        setStep("saving")
        try {
            await acceptInvitation(invite, password, address)
        } catch (error) {
            if (!active.current) return
            submitting.current = false
            setStep("form")
            setError(error instanceof InvitationError ? error.message : "Couldn’t confirm setup. Try signing in if your account was created.")
            return
        }

        // Acceptance consumes the link. Never submit it again if sign-in fails.
        if (!active.current) return
        for (const field of form.querySelectorAll<HTMLInputElement>('input[autocomplete="new-password"]')) {
            field.value = ""
        }
        setCreatedEmail(address)
        setStep("signing")
        let current: CurrentUser
        try {
            current = await login(address, password)
            if (current.email?.toLowerCase() !== address.toLowerCase() || !current.isBetaTester)
                throw new Error("Couldn’t confirm the new beta session.")
        } catch {
            if (active.current) setStep("manual")
            return
        }
        if (!active.current) return
        setStep("success")
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) onLogin(current)
        else timer.current = window.setTimeout(() => onLogin(current), 800)
    }

    const phase = step === "success" ? "success" : busy || checking ? "pending"
        : error || sessionError || step === "manual" ? "error" : "idle"

    return (
        <PocketCard title="Welcome to AccentSteps" phase={phase}>
            {checking ? <p role="status">Checking your invitation…</p>
                : sessionError ? <p role="alert">Couldn’t check your session. Reopen your invitation to retry.</p>
                : signedIn ? <p role="status">You’re already signed in. Open the invitation in a private window to create a separate account.</p>
                : step === "manual" ? (
                    <>
                        <p role="alert">Your account is ready, but automatic sign-in didn’t finish. Sign in with your new password.</p>
                        <button className="pocket-submit" type="button" onClick={() => onDone(createdEmail)}>Continue to sign in</button>
                    </>
                ) : email === undefined ? <p role="alert">{error}</p> : (
                    <>
                        <p className="pocket-intro">Create your beta account to start practising.</p>
                        <form className="pocket-setup" onSubmit={submit} onInput={() => setError("")}
                            aria-label="Beta invitation" aria-busy={busy}>
                            {email === null ? (
                                <>
                                    <label htmlFor="signup-email">Email</label>
                                    <input id="signup-email" name="username" type="email" autoComplete="username"
                                        placeholder="you@example.com" maxLength={256} required disabled={busy} />
                                </>
                            ) : (
                                <>
                                    <p className="pocket-intro">Joining as <strong>{email}</strong></p>
                                    <input type="hidden" name="username" autoComplete="username" value={email} />
                                </>
                            )}
                            <PocketPassword name="password" label="New password" creating disabled={busy} />
                            <p id="password-hint">Use at least 6 characters with uppercase and lowercase letters, a number and a symbol.</p>
                            <PocketPassword name="confirm" label="Confirm password" creating disabled={busy} />
                            <div className="pocket-message">
                                <p role="alert">{error}</p>
                                <p role="status">{step === "success" ? "Opening lessons…" : step === "signing" ? "Account created." : ""}</p>
                            </div>
                            <button className="pocket-submit" type="submit" disabled={busy}>
                                {step === "success" ? "You’re in!" : step === "signing" ? "Signing in…"
                                    : busy ? "Creating account…" : email === null ? "Create account" : "Set password"}
                            </button>
                        </form>
                    </>
                )}
            <button disabled={busy} className="pocket-browse" type="button" onClick={() => onDone("")}>
                {signedIn ? "Back to lessons" : "Browse lessons"}
            </button>
        </PocketCard>
    )
}

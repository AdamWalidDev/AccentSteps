import { useEffect, useState, type FormEvent } from "react"
import { acceptInvitation, InvitationError, previewInvitation, type Invitation } from "./invitations"

type PasswordSetupProps = {
    invite: Invitation
    signedIn: boolean
    onDone: (email: string) => void
}

export default function PasswordSetup({ invite, signedIn, onDone }: PasswordSetupProps) {
    const [email, setEmail] = useState("")
    const [error, setError] = useState("")
    const [pending, setPending] = useState(false)
    const [complete, setComplete] = useState(false)

    useEffect(() => {
        const controller = new AbortController()
        previewInvitation(invite, controller.signal)
            .then(setEmail)
            .catch(error => {
                if (!controller.signal.aborted)
                    setError(error instanceof InvitationError ? error.message : "Couldn’t check your invitation. Reopen the link to try again.")
            })
        return () => controller.abort()
    }, [invite])

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        const password = String(data.get("password"))
        if (password !== data.get("confirm")) {
            setError("The passwords don’t match. Please check both entries.")
            return
        }

        setError("")
        setPending(true)
        try {
            await acceptInvitation(invite, password)
            setComplete(true)
        } catch (error) {
            setError(error instanceof InvitationError ? error.message : "Couldn’t save your password. Please try again.")
        } finally {
            setPending(false)
        }
    }

    return (
        <main className="invitation-page">
            <img src="/images/accentsteps-wordmark.svg" width="184" height="32" alt="AccentSteps" />
            <section className="invite-panel">
                <p className="invite-eyebrow">Beta invitation</p>
                <h1>{complete ? "Your account is ready" : "Set your password"}</h1>
                {complete ? (
                    <p role="status">Sign in with <strong>{email}</strong> and your new password to start practising.</p>
                ) : email ? (
                    <form onSubmit={submit}>
                        <p>You’re joining AccentSteps as <strong>{email}</strong>.</p>
                        <input type="hidden" name="username" autoComplete="username" value={email} />
                        <label htmlFor="password">New password</label>
                        <input id="password" name="password" type="password" autoComplete="new-password"
                            minLength={6} maxLength={256} aria-describedby="password-hint" required />
                        <p id="password-hint">Use at least 6 characters, including uppercase and lowercase letters, a number and a symbol.</p>
                        <label htmlFor="confirm">Confirm password</label>
                        <input id="confirm" name="confirm" type="password" autoComplete="new-password" maxLength={256} required />
                        <button className="invite-action" disabled={pending}>
                            {pending ? "Saving…" : "Set password"}
                        </button>
                    </form>
                ) : !error && <p role="status">Checking your invitation…</p>}
                {error && <p role="alert">{error}</p>}
                <button type="button" className={complete ? "invite-action" : undefined} disabled={pending} onClick={() => onDone(complete && !signedIn ? email : "")}>
                    {complete && !signedIn ? "Continue to sign in" : "Back to lessons"}
                </button>
            </section>
        </main>
    )
}

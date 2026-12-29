import { useRef, useState } from "react"
import {
    createPrivateInvite, invitationLink, inviteBetaTester, InvitationError, privateInvitationMessage,
} from "./invitations"

export default function InviteBetaTester() {
    const [open, setOpen] = useState(false)
    return (
        <>
            <button type="button" className="invite-toggle" aria-expanded={open}
                onClick={() => setOpen(!open)}>
                {open ? "Close invitation" : "Invite beta tester"}
            </button>
            {open && <InvitationForm />}
        </>
    )
}

function InvitationForm() {
    const [email, setEmail] = useState("")
    const [pending, setPending] = useState(false)
    const [replace, setReplace] = useState(false)
    const [link, setLink] = useState("")
    const [error, setError] = useState("")
    const [copyStatus, setCopyStatus] = useState("")
    const linkInput = useRef<HTMLInputElement>(null)
    const message = privateInvitationMessage(link)
    const [showMessage, setShowMessage] = useState(false)
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)

    async function create(kind: "private" | "addressed") {
        setPending(true)
        setError("")
        try {
            const invite = kind === "private" ? await createPrivateInvite() : await inviteBetaTester(email, replace)
            if (!invite) {
                setReplace(true)
                return
            }
            if (kind === "private") setEmail("")
            setLink(invitationLink(window.location.origin, invite))
        } catch (error) {
            setError(error instanceof InvitationError ? error.message : "Couldn’t create a link. Try again.")
        } finally {
            setPending(false)
        }
    }

    async function copy(kind: "link" | "message") {
        try {
            await navigator.clipboard.writeText(kind === "link" ? link : message)
            setCopyStatus(kind === "link" ? "Link copied." : "Message copied. Send it privately to one tester.")
        } catch {
            if (kind === "link") linkInput.current?.select()
            else setShowMessage(true)
            setCopyStatus(`Select the ${kind} and copy it manually.`)
        }
    }

    return (
        <section className="invite-panel" aria-label="Beta invitation">
            {link ? (
                <>
                    <p role="status">
                        {email ? <>Share this link privately with <strong>{email}</strong>.</>
                            : "Send privately to one tester. Anyone with this link can claim the account."}
                        {" "}It works once and expires in 24 hours.
                    </p>
                    {local && <p>This local link only works on this computer.</p>}
                    <div className="invite-fields">
                        <input aria-label="Private invitation link" readOnly ref={linkInput} value={link}
                            onFocus={event => event.target.select()} />
                        {!email && <button type="button" className="invite-action" onClick={() => copy("message")}>
                            Copy message
                        </button>}
                        <button type="button" onClick={() => copy("link")}>Copy link</button>
                        <button type="button" onClick={() => {
                            setEmail("")
                            setLink("")
                            setReplace(false)
                            setCopyStatus("")
                            setShowMessage(false)
                        }}>Invite another</button>
                    </div>
                    {showMessage && <textarea aria-label="Invitation message" readOnly rows={8}
                        value={message} onFocus={event => event.target.select()} />}
                    {copyStatus && <p role="status">{copyStatus}</p>}
                </>
            ) : (
                <form onSubmit={event => { event.preventDefault(); void create("addressed") }} aria-label="Invite beta tester">
                    <div className="invite-fields">
                        <p>Let one tester choose their email and password.</p>
                        <button type="button" className="invite-action" disabled={pending}
                            onClick={() => create("private")}>Create private link</button>
                    </div>
                    <label htmlFor="tester-email">Or invite a specific email address</label>
                    <div className="invite-fields">
                        <input id="tester-email" type="email" autoComplete="off" maxLength={256}
                            required value={email} disabled={pending} placeholder="name@example.com"
                            onChange={event => {
                                setEmail(event.target.value)
                                setReplace(false)
                                setError("")
                            }} />
                        <button className="invite-action" disabled={pending}>
                            {replace ? "Replace link" : "Create link"}
                        </button>
                    </div>
                    {pending && <p role="status">Creating invitation…</p>}
                    {replace && <p role="status">This person already has an invitation. Replacing it will cancel the old link.</p>}
                    {error && <p role="alert">{error}</p>}
                </form>
            )}
        </section>
    )
}

import { useRef, useState, type FormEvent } from "react"
import { invitationLink, inviteBetaTester, InvitationError } from "./invitations"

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
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)

    async function create(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        setPending(true)
        setError("")
        try {
            const invite = await inviteBetaTester(email, replace)
            if (invite) setLink(invitationLink(window.location.origin, invite))
            else setReplace(true)
        } catch (error) {
            setError(error instanceof InvitationError ? error.message : "Couldn’t create a link. Try again.")
        } finally {
            setPending(false)
        }
    }

    async function copy() {
        try {
            await navigator.clipboard.writeText(link)
            setCopyStatus("Link copied.")
        } catch {
            linkInput.current?.select()
            setCopyStatus("Select the link and copy it manually.")
        }
    }

    return (
        <section className="invite-panel" aria-label="Beta invitation">
            {link ? (
                <>
                    <p role="status">Share this single-use link privately with <strong>{email}</strong>. It expires in 24 hours.</p>
                    {local && <p>This local link only works on this computer.</p>}
                    <div className="invite-fields">
                        <input aria-label="Private invitation link" readOnly ref={linkInput} value={link}
                            onFocus={event => event.target.select()} />
                        <button type="button" className="invite-action" onClick={copy}>Copy link</button>
                        <button type="button" onClick={() => {
                            setEmail("")
                            setLink("")
                            setReplace(false)
                            setCopyStatus("")
                        }}>Invite another</button>
                    </div>
                    {copyStatus && <p role="status">{copyStatus}</p>}
                </>
            ) : (
                <form onSubmit={create} aria-label="Invite beta tester">
                    <label htmlFor="tester-email">Tester’s email address</label>
                    <div className="invite-fields">
                        <input id="tester-email" type="email" autoComplete="off" maxLength={256}
                            required value={email} disabled={pending} placeholder="name@example.com"
                            onChange={event => {
                                setEmail(event.target.value)
                                setReplace(false)
                                setError("")
                            }} />
                        <button className="invite-action" disabled={pending}>
                            {pending ? "Creating…" : replace ? "Replace link" : "Create link"}
                        </button>
                    </div>
                    {replace && <p role="status">This person already has an invitation. Replacing it will cancel the old link.</p>}
                    {error && <p role="alert">{error}</p>}
                </form>
            )}
        </section>
    )
}

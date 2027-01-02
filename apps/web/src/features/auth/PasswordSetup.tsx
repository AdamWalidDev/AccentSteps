import { useLanguage } from "../../language"
import { useEffect, useRef, useState, type FormEvent } from "react"
import { login, type CurrentUser } from "./auth"
import { acceptInvitation, InvitationError, previewInvitation, type Invitation } from "./invitations"
import PocketCard from "./PocketCard"
import PocketPassword from "./PocketPassword"

function invitationError(error: string) {
    switch (error) {
        case "The passwords don’t match. Please check both entries.":
            return "كلمتا المرور غير متطابقتين. تحقّق منهما."
        case "Couldn’t check your invitation. Reopen the link to try again.":
            return "تعذّر التحقق من دعوتك. افتح الرابط مرة أخرى."
        case "Couldn’t confirm setup. Try signing in if your account was created.":
            return "تعذّر تأكيد إنشاء الحساب. جرّب تسجيل الدخول إذا كان حسابك قد أُنشئ."
        case "This link is invalid, expired or already used. Ask your admin for a new invitation.":
            return "هذا الرابط غير صالح أو انتهت صلاحيته أو استُخدم من قبل. اطلب دعوة جديدة."
        default:
            return "تحقّق من البريد الإلكتروني وشروط كلمة المرور ثم حاول مرة أخرى."
    }
}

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
    const { t } = useLanguage()
    // Null means the tester chooses the email. Addressed invitations stay bound.
    const [email, setEmail] = useState<string | null>()
    const [error, setError] = useState("")
    const message = error && t(error, invitationError(error))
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
        <PocketCard title={t("Welcome to AccentSteps", "مرحبًا بك في AccentSteps")} phase={phase}>
            {checking ? <p role="status">{t("Checking your invitation…", "جارٍ التحقق من دعوتك…")}</p>
                : sessionError ? <p role="alert">{t("Couldn’t check your session. Reopen your invitation to retry.", "تعذّر التحقق من جلستك. افتح رابط الدعوة مرة أخرى.")}</p>
                : signedIn ? <p role="status">{t("You’re already signed in. Open the invitation in a private window to create a separate account.", "أنت مسجّل الدخول بالفعل. افتح الدعوة في نافذة تصفّح خاصة لإنشاء حساب منفصل.")}</p>
                : step === "manual" ? (
                    <>
                        <p role="alert">{t("Your account is ready, but automatic sign-in didn’t finish. Sign in with your new password.", "حسابك جاهز. تعذّر تسجيل الدخول تلقائيًا، فسجّل الدخول بكلمة مرورك الجديدة.")}</p>
                        <button className="pocket-submit" type="button" onClick={() => onDone(createdEmail)}>{t("Continue to sign in", "متابعة تسجيل الدخول")}</button>
                    </>
                ) : email === undefined ? <p role="alert">{message}</p> : (
                    <>
                        <p className="pocket-intro">{t("Create your beta account to start practising.", "أنشئ حسابك التجريبي لبدء التدريب.")}</p>
                        <form className="pocket-setup" onSubmit={submit} onInput={() => setError("")}
                            aria-label={t("Beta invitation", "دعوة للنسخة التجريبية")} aria-busy={busy}>
                            {email === null ? (
                                <>
                                    <label htmlFor="signup-email">{t("Email", "البريد الإلكتروني")}</label>
                                    <input id="signup-email" name="username" type="email" dir="ltr" autoComplete="username"
                                        placeholder="you@example.com" maxLength={256} required disabled={busy} />
                                </>
                            ) : (
                                <>
                                    <p className="pocket-intro">{t("Joining as", "البريد الإلكتروني للحساب")} <strong dir="ltr">{email}</strong></p>
                                    <input type="hidden" name="username" autoComplete="username" value={email} />
                                </>
                            )}
                            <PocketPassword name="password" label={t("New password", "كلمة المرور الجديدة")} creating disabled={busy} />
                            <p id="password-hint">{t("Use at least 6 characters with uppercase and lowercase letters, a number and a symbol.", "استخدم 6 أحرف على الأقل، تشمل أحرفًا إنجليزية كبيرة وصغيرة ورقمًا ورمزًا.")}</p>
                            <PocketPassword name="confirm" label={t("Confirm password", "تأكيد كلمة المرور")} creating disabled={busy} />
                            <div className="pocket-message">
                                <p role="alert">{message}</p>
                                <p role="status">{step === "success" ? t("Opening lessons…", "جارٍ فتح الدروس…") : step === "signing" ? t("Account created.", "تم إنشاء الحساب.") : ""}</p>
                            </div>
                            <button className="pocket-submit" type="submit" disabled={busy}>
                                {step === "success" ? t("You’re in!", "أهلًا بك!") : step === "signing" ? t("Signing in…", "جارٍ تسجيل الدخول…")
                                    : busy ? t("Creating account…", "جارٍ إنشاء الحساب…") : email === null ? t("Create account", "إنشاء حساب") : t("Set password", "تعيين كلمة المرور")}
                            </button>
                        </form>
                    </>
                )}
            <button disabled={busy} className="pocket-browse" type="button" onClick={() => onDone("")}>
                {signedIn ? t("Back to lessons", "العودة إلى الدروس") : t("Browse lessons", "تصفّح الدروس")}
            </button>
        </PocketCard>
    )
}

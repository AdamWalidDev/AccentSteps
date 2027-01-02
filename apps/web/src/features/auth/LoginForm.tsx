import { useLanguage } from "../../language"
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
    const { t } = useLanguage()
    const [phase, setPhase] = useState<"idle" | "pending" | "success" | "error">("idle")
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
        }
    }

    async function signIn(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (checkingSession || submitting.current) return
        submitting.current = true
        const data = new FormData(event.currentTarget)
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
        }
    }

    return (
        <PocketCard title={t("Welcome back", "أهلًا بعودتك")} phase={phase}>
            <p className="pocket-intro">{t("Sign in with your beta account or try a free check.", "سجّل الدخول بحسابك التجريبي أو جرّب تقييم النطق مجانًا.")}</p>
            <form className="pocket-signin" onSubmit={signIn} onInput={clearFailure} aria-label={t("Sign in", "تسجيل الدخول")} aria-busy={busy || checkingSession}>
                <label htmlFor="pocket-email">{t("Email", "البريد الإلكتروني")}</label>
                <input id="pocket-email" name="email" type="email" dir="ltr" autoComplete="username"
                    defaultValue={initialEmail} placeholder="you@example.com" required disabled={busy || checkingSession} />
                <PocketPassword name="password" label={t("Password", "كلمة المرور")} disabled={busy || !!checkingSession} />
                <div className="pocket-message">
                    <p role="alert">{!busy && (phase === "error" ? t("Couldn’t sign in. Check your email and password or try again later.",
                        "تعذّر تسجيل الدخول. تحقّق من البريد الإلكتروني وكلمة المرور أو حاول لاحقًا.") : sessionError)}</p>
                    <p role="status">{checkingSession ? t("Checking your session…", "جارٍ التحقق من جلستك…") : phase === "success" ? t("You’re in!", "أهلًا بك!") : ""}</p>
                </div>
                <button className="pocket-submit" type="submit" disabled={busy || checkingSession}>
                    {phase === "success" ? t("Signed in!", "تم تسجيل الدخول!") : phase === "pending" ? t("Signing in…", "جارٍ تسجيل الدخول…") : t("Sign in", "تسجيل الدخول")}
                </button>
            </form>
            <button className="pocket-trial" type="button" disabled={busy} onClick={onTrial}>{t("Try a free pronunciation check", "جرّب تقييم النطق مجانًا")}</button>
            <button className="pocket-browse" type="button" disabled={busy} onClick={onBrowse}>{t("Browse lessons", "تصفّح الدروس")}</button>
            <p className="pocket-hint">{t("No account needed. Record as often as you like and check one sample for free.", "لا تحتاج إلى حساب. سجّل قدر ما تشاء واحصل على تقييم مجاني واحد.")}</p>
        </PocketCard>
    )
}

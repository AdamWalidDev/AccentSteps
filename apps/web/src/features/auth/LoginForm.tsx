import { useActionState } from "react"
import { login, type CurrentUser } from "./auth"

type LoginFormProps = {
    initialEmail?: string
    onLogin: (user: CurrentUser) => void
}

export default function LoginForm({ initialEmail, onLogin }: LoginFormProps) {
    async function signIn(_: string, data: FormData) {
        const email = String(data.get("email") ?? "")
        const password = String(data.get("password") ?? "")

        let user: CurrentUser
        try {
            user = await login(email, password)
        } catch {
            return "Couldn’t sign in. Check your email and password or try again later."
        }

        onLogin(user)
        return ""
    }

    const [error, submit, pending] = useActionState(signIn, "")

    return (
        <form action={submit} aria-label="Sign in">
            <label>
                Email
                <input
                    name="email"
                    defaultValue={initialEmail}
                    type="email"
                    autoComplete="username"
                    required
                />
            </label>

            <label>
                Password
                <input
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                />
            </label>

            {error && <p role="alert">{error}</p>}

            <button type="submit" disabled={pending}>
                {pending ? "Signing in…" : "Sign in"}
            </button>
        </form>
    )
}

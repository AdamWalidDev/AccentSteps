export type CurrentUser = {
    email: string | null
    isAdmin: boolean
    isBetaTester: boolean
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
    const response = await fetch("/auth/me", { cache: "no-store" })
    if (response.status === 401) return null
    if (!response.ok) throw new Error("Couldn’t check your session.")

    const user = await response.json()
    if (!user || (user.email !== null && typeof user.email !== "string") ||
        typeof user.isAdmin !== "boolean" || typeof user.isBetaTester !== "boolean") {
        throw new Error("Invalid session response.")
    }
    return user
}

export async function getToken(signal?: AbortSignal): Promise<string> {
    const response = await fetch("/antiforgery-token", { signal })
    if (!response.ok) throw new Error("Couldn’t get a security token.")
    const { token } = await response.json()
    if (typeof token !== "string" || !token.trim()) throw new Error("Missing security token.")
    return token
}

export async function login(email: string, password: string): Promise<CurrentUser> {
    const response = await fetch("/auth/login", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            RequestVerificationToken: await getToken(),
        },
        body: JSON.stringify({ email: email.trim(), password }),
    })
    if (response.status === 401) throw new Error("Check your email and password.")
    if (!response.ok) throw new Error("Couldn’t sign in.")
    const user = await getCurrentUser()
    if (!user) throw new Error("Couldn’t confirm your session.")
    return user
}

export async function logout(): Promise<void> {
    const response = await fetch("/auth/logout", {
        method: "POST",
        headers: { RequestVerificationToken: await getToken() },
    })
    if (!response.ok && response.status !== 401) throw new Error("Couldn’t sign out.")
}

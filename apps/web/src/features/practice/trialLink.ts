function isTrialPath(path: string) {
    return path === "/try" || path === "/try/"
}

export function isTrialLink(url: URL) {
    return isTrialPath(url.pathname) || url.searchParams.get("try") === "1"
}

export function withoutTrial(url: URL) {
    const home = new URL(url)
    if (isTrialPath(home.pathname)) home.pathname = "/"
    home.searchParams.delete("try")
    return home
}

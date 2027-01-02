import { test, expect } from "@playwright/test"

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

const button = (page, name) => page.getByRole("button", { name, exact: true })
const word = {
    word: "People", accuracy: 68, startMs: 30, durationMs: 260,
    phonemes: [{ phoneme: "p", accuracy: 45 }, { phoneme: "i", accuracy: 85 }],
}

async function setup(page, signedIn = false) {
    const uploads = []
    await page.route("**/auth/me", route => route.fulfill(signedIn
        ? { json: { email: "tester@example.invalid", isAdmin: false, isBetaTester: true } }
        : { status: 401 }))
    await page.route("**/guest/usage", route => route.fulfill({ json: { status: "available" } }))
    await page.route("**/antiforgery-token", route => route.fulfill({ json: { token: "test" } }))
    await page.route("**/recordings/usage", route => route.fulfill({ json: { remaining: 8 } }))
    await page.route("**/practice-activity", route => route.fulfill({ status: 204 }))
    await page.route("**/recommendations**", route => route.fulfill({ status: 404 }))
    await page.route(/\/(guest\/check|recordings|feedback)$/, async route => {
        const path = new URL(route.request().url()).pathname
        uploads.push(path)
        if (path === "/feedback") {
            expect(route.request().postDataJSON()).toEqual({ focusWord: word, language: "ar" })
            return route.fulfill({ json: { feedback: "ابدأ بفتح الشفتين بسرعة.", weakestPhoneme: word.phonemes[0] } })
        }
        if (path === "/recordings") {
            const data = route.request().postDataBuffer().toString("utf8")
            expect(data).toContain("It was a rainy day.")
            expect(data).not.toContain("يوم ممطر")
        }
        return route.fulfill({ json: { message: "Pronunciation score: 84/100.", assessment: { words: [word] } } })
    })
    return uploads
}

async function language(page, name) {
    await page.locator(".language-toggle").tap()
    await button(page.locator(".language-panel"), name).tap()
    await expect(page.locator(".language-panel")).toBeHidden()
}

test("login and mobile menu change language without losing form values or navigating away", async ({ page }) => {
    const requests = await setup(page)
    await page.goto("/")
    await page.getByLabel("Email", { exact: true }).fill("tester@example.invalid")
    await language(page, "العربية")
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl")
    await expect(page.getByLabel("البريد الإلكتروني")).toHaveValue("tester@example.invalid")
    await page.reload()
    await button(page, "جرّب تقييم النطق مجانًا").tap()
    await expect(page.locator("h1")).toHaveText("يوم ممطر")
    await page.setViewportSize({ width: 320, height: 640 })
    await button(page, "فتح القائمة").tap()
    const menu = page.getByRole("dialog")
    await expect(button(menu, "العربية")).toHaveAttribute("aria-pressed", "true")
    await expect(button(menu, "تسجيل الدخول")).toBeInViewport({ratio: 1})
    await button(menu, "English").tap()
    await button(menu, "Close menu").tap()
    await expect(page.locator("h1")).toHaveText("A rainy day")
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr")
    expect(requests).toEqual([])
})

for (const signedIn of [false, true]) {
    test((signedIn ? "Beta" : "Guest") + " Arabic coaching preserves a take and never checks twice", async ({ page }) => {
        const requests = await setup(page, signedIn)
        await page.context().grantPermissions(["microphone"])
        await page.goto(signedIn ? "/?lang=ar" : "/try?lang=ar&utm_source=sample")
        if (signedIn) await button(page, "تدرّب على نص «يوم ممطر»").tap()
        else expect(new URL(page.url()).searchParams.get("utm_source")).toBe("sample")
        await expect(page.locator("html")).toHaveAttribute("lang", "ar")
        await expect(page.locator(".practice-text")).toHaveCSS("direction", "ltr")
        await expect(page.locator(".practice-text")).toContainText("It was a rainy day.")
        await button(page, "ابدأ التسجيل").tap()
        await expect(page.locator(".language-toggle")).toBeDisabled()
        await expect(page.getByRole("timer")).toBeVisible()
        await page.waitForTimeout(750)
        await button(page, "أوقف التسجيل").tap()
        await expect(button(page, "قيّم نطقي")).toBeEnabled()
        await language(page, "English")
        await expect(button(page, "Check pronunciation")).toBeEnabled()
        await language(page, "العربية")
        expect(requests).toEqual([])
        await button(page, "قيّم نطقي").tap()
        const coaching = page.locator(".coaching-tip")
        await expect(page.locator(".feedback-word")).toHaveText("People")
        await expect(page.locator(".focus-word-accuracy")).toContainText("68%")
        await expect(coaching).toContainText("بداية كلمة")
        const tip = signedIn ? "ابدأ بفتح الشفتين" : "أغلق شفتيك"
        await expect(coaching).toContainText(tip)
        await expect(page.locator(".word-player")).toHaveCount(2)
        await language(page, "English")
        await expect(coaching).toContainText("Close your lips")
        await language(page, "العربية")
        await expect(coaching).toContainText(tip)
        await expect(page.locator(".focus-word-accuracy")).toContainText("68%")
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
        expect(requests).toEqual(signedIn ? ["/recordings", "/feedback"] : ["/guest/check"])
    })
}

test("Arabic invitation links preserve the private token and allow switching before account creation", async ({ page }) => {
    await setup(page)
    const previews = []
    await page.route("**/auth/invitations/preview", route => {
        previews.push(route.request().postDataJSON())
        return route.fulfill({ json: { chooseEmail: true } })
    })
    await page.goto("/?lang=ar&utm_source=invite#signup=private-test-token")
    const email = page.getByLabel("البريد الإلكتروني")
    await email.fill("test@example.invalid")
    expect(new URL(page.url()).hash).toBe("")
    expect(new URL(page.url()).search).toBe("?utm_source=invite")
    await page.locator(".language-toggle").tap()
    await page.keyboard.press("Escape")
    await expect(page.locator(".language-panel")).toBeHidden()
    await expect(email).toHaveValue("test@example.invalid")
    await language(page, "English")
    await expect(page.getByLabel("Email", { exact: true })).toHaveValue("test@example.invalid")
    expect(previews).toEqual([{ userId: null, token: "private-test-token" }])
})

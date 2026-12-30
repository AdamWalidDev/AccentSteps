import { expect, test } from "@playwright/test";

const beta = {email: "tester@example.invalid", isAdmin: false, isBetaTester: true};
const admin = {email: "admin@example.invalid", isAdmin: true, isBetaTester: false};

async function mockApi(page, initialUser = null) {
    let user = initialUser;
    const calls = [];
    await page.route(/^http:\/\/127\.0\.0\.1:4173\/(auth|admin|recordings|feedback|antiforgery-token)(\/|$)/, async route => {
        const path = new URL(route.request().url()).pathname;
        calls.push(path);
        if (path === "/auth/me") return route.fulfill(user ? {json: user} : {status: 401});
        if (path === "/antiforgery-token") return route.fulfill({json: {token: "test-token"}});
        if (path === "/auth/login") {
            expect(route.request().headers().requestverificationtoken).toBe("test-token");
            const {email, password} = route.request().postDataJSON();
            await new Promise(resolve => setTimeout(resolve, 350));
            if (password !== "test-password") return route.fulfill({status: 401});
            user = email === admin.email ? admin : beta;
            return route.fulfill({json: {message: "OK"}});
        }
        if (path === "/auth/logout") {
            user = null;
            return route.fulfill({status: 204});
        }
        if (path === "/auth/invitations/preview") return route.fulfill({json: {chooseEmail: true}});
        if (path === "/auth/invitations/accept") return route.fulfill({status: 204});
        return route.fulfill({status: 403});
    });
    return calls;
}

for (const viewport of [{width: 320, height: 640}, {width: 390, height: 844}, {width: 1280, height: 800}]) {
    test(`Pocket Coach layout and login states at ${viewport.width}px`, async ({page}) => {
        await page.setViewportSize(viewport);
        await mockApi(page);
        await page.goto("/");
        const email = page.getByLabel("Email", {exact: true});
        const password = page.getByLabel("Password", {exact: true});
        const fox = page.locator(".pocket-stage .coach-fox");
        const submit = page.getByRole("button", {name: "Sign in", exact: true});
        await expect(email).toBeEnabled();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
        expect(await fox.getAttribute("aria-hidden")).toBe("true");
        await email.focus();
        await email.fill(beta.email);
        await expect(fox).toHaveAttribute("data-pose", "tracking");
        const position = () => submit.evaluate(el => {
            const r = el.getBoundingClientRect();
            return [r.x + window.scrollX, r.y + window.scrollY, r.width, r.height];
        });
        const before = await position();
        await page.keyboard.press("Tab");
        await expect(password).toBeFocused();
        await expect(fox).toHaveAttribute("data-pose", "privacy");
        await password.fill("wrong-password");
        await page.getByRole("button", {name: "Show password"}).click();
        await expect(password).toHaveAttribute("type", "text");
        await expect(fox).toHaveAttribute("data-pose", "privacy");
        await page.getByRole("button", {name: "Hide password"}).click();
        await expect(password).toHaveAttribute("type", "password");
        await submit.click();
        await expect(fox).toHaveAttribute("data-pose", "thinking");
        await expect(page.getByRole("button", {name: "Browse lessons"})).toBeDisabled();
        await expect(page.getByRole("alert")).toContainText("Couldn’t sign in");
        const after = await position();
        expect(after).toEqual(before);
        await password.fill("test-password");
        await submit.click();
        await expect(fox).toHaveAttribute("data-pose", "celebrating");
        await expect(page.getByRole("heading", {name: "Choose your lesson"})).toBeVisible();
        await expect(page.getByRole("status")).toContainText(beta.email);
        await expect(page.getByRole("button", {name: "Invite beta tester"})).toHaveCount(0);
    });
}

test("guest can record and replay locally, with no paid requests", async ({page, context}) => {
    await context.grantPermissions(["microphone"]);
    const calls = await mockApi(page);
    await page.goto("/");
    await page.getByRole("button", {name: "Browse lessons"}).click();
    await expect(page.getByText("Guest practice: recordings stay in your browser.")).toBeVisible();
    await page.getByRole("button", {name: /Practise passage:/}).first().click();
    await expect(page.getByText(/Your audio stays in this browser/)).toBeVisible();
    await page.getByRole("button", {name: "Start recording"}).click();
    await expect(page.getByRole("button", {name: "Stop recording"})).toBeVisible();
    await page.waitForTimeout(500);
    await page.getByRole("button", {name: "Stop recording"}).click();
    await expect(page.getByRole("heading", {name: "Your recording"})).toBeVisible();
    await expect(page.locator("audio[src^='blob:']")).toHaveCount(1);
    await page.getByRole("button", {name: "Play recording"}).click();
    await expect(page.getByRole("button", {name: "Pause recording"})).toBeVisible();
    expect(calls.every(path => path === "/auth/me")).toBe(true);
    await page.getByRole("button", {name: "Back to lessons"}).click();
    await page.getByRole("button", {name: "Sign in", exact: true}).click();
    await expect(page.getByRole("heading", {name: "Welcome back"})).toBeVisible();
});

test("restored admin session bypasses login; sign out returns to login", async ({page}) => {
    await mockApi(page, admin);
    await page.goto("/");
    await expect(page.getByRole("button", {name: "Invite beta tester"})).toBeVisible();
    await page.getByRole("button", {name: "Sign out"}).click();
    await expect(page.getByRole("heading", {name: "Welcome back"})).toBeVisible();
});

test("private invitation takes precedence and prefills the new login", async ({page}) => {
    await mockApi(page);
    await page.goto("/#signup=sample-test-token");
    await expect(page.getByRole("heading", {name: "Create your beta account"})).toBeVisible();
    await page.getByLabel("Email", {exact: true}).fill(beta.email);
    await page.getByLabel("New password").fill("Test-password1!");
    await page.getByLabel("Confirm password").fill("Test-password1!");
    await page.getByRole("button", {name: "Create account"}).click();
    await page.getByRole("button", {name: "Continue to sign in"}).click();
    await expect(page.getByLabel("Email", {exact: true})).toHaveValue(beta.email);
});

test("reduced motion disables decorative movement; successful admin sign in keeps access", async ({page}) => {
    await page.emulateMedia({reducedMotion: "reduce"});
    await mockApi(page);
    await page.goto("/");
    await expect(page.locator(".fox-blink")).toHaveCSS("animation-name", "none");
    await page.getByLabel("Email", {exact: true}).fill(admin.email);
    await page.getByLabel("Password", {exact: true}).fill("test-password");
    await page.getByRole("button", {name: "Sign in", exact: true}).click();
    await expect(page.getByRole("button", {name: "Invite beta tester"})).toBeVisible();
});

test("leaving the password group conceals the password by mouse and keyboard", async ({page}) => {
    await mockApi(page);
    await page.goto("/");
    const password = page.getByLabel("Password", {exact: true});
    const show = page.getByRole("button", {name: "Show password"});
    await password.fill("sample");
    await show.click();
    await expect(password).toHaveAttribute("type", "text");
    await page.getByLabel("Email", {exact: true}).click();
    await expect(password).toHaveAttribute("type", "password");
    await password.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await expect(password).toHaveAttribute("type", "text");
    await page.keyboard.press("Shift+Tab");
    await expect(password).toHaveAttribute("type", "text");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(password).toHaveAttribute("type", "password");
});

test("failed login stops thinking and editing either field clears the alert", async ({page}) => {
    await mockApi(page);
    await page.goto("/");
    const email = page.getByLabel("Email", {exact: true});
    const password = page.getByLabel("Password", {exact: true});
    await email.fill(beta.email);
    await password.fill("incorrect");
    for (const field of [email, password]) {
        await page.locator(".pocket-submit").click();
        await expect(page.getByRole("alert")).toContainText("Couldn’t sign in");
        await expect(page.locator(".coach-fox")).toHaveAttribute("data-pose", "concerned");
        await field.press("End");
        await field.press("x");
        await expect(page.getByRole("alert")).toBeEmpty();
    }
});

test("guest choice survives delayed account restoration and refresh until explicit return", async ({page, context}) => {
    await context.grantPermissions(["microphone"]);
    const calls = await mockApi(page, admin);
    const gate = Promise.withResolvers();
    await page.route("**/auth/me", async route => {
        await gate.promise;
        await route.fallback();
    });
    await page.goto("/");
    await page.getByRole("button", {name: "Browse lessons"}).click();
    gate.resolve();
    const resume = page.getByRole("button", {name: "Continue to account"});
    await expect(resume).toBeVisible();
    await page.reload();
    await expect(resume).toBeVisible();
    await page.locator(".practise-passage").click();
    await expect(page.locator(".assessment-note")).toContainText("Your audio stays in this browser");
    await page.getByRole("button", {name: "Start recording"}).click();
    await expect(page.getByRole("timer")).toContainText(/^0:0[1-9]/);
    await page.getByRole("button", {name: "Stop recording"}).click();
    await expect(page.getByRole("heading", {name: "Your recording"})).toBeVisible();
    expect(calls.filter(path => path !== "/auth/me")).toEqual([]);
    await page.getByRole("button", {name: "Back to lessons"}).click();
    await resume.click();
    await page.reload();
    await expect(page.getByRole("button", {name: "Invite beta tester"})).toBeVisible();
});

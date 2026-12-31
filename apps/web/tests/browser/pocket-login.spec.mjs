import { expect, test } from "@playwright/test";

const beta = {email: "tester@example.invalid", isAdmin: false, isBetaTester: true};
const admin = {email: "admin@example.invalid", isAdmin: true, isBetaTester: false};

async function mockApi(page, initialUser = null) {
    let user = initialUser;
    const calls = [];
    await page.route(/^http:\/\/127\.0\.0\.1:4173\/(auth|admin|recordings|feedback|practice-activity|antiforgery-token)(\/|$)/, async route => {
        const path = new URL(route.request().url()).pathname;
        calls.push(path);
        if (path === "/auth/me") return route.fulfill(user ? {json: user} : {status: 401});
        if (path === "/antiforgery-token") return route.fulfill({json: {token: "test-token"}});
        if (path === "/auth/login") {
            expect(route.request().headers().requestverificationtoken).toBe("test-token");
            const {email, password} = route.request().postDataJSON();
            await new Promise(resolve => setTimeout(resolve, 350));
            if (password !== "test-password" && password !== "Test-password1!") return route.fulfill({status: 401});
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
        await expect(page.getByText(/These counts contain no audio/)).toBeVisible();
        await expect(page.getByRole("button", {name: "Practice analytics"})).toHaveCount(0);
    });
}

test("the login fox stays beside Password when the phone keyboard takes up space", async ({page}) => {
    await page.setViewportSize({width: 320, height: 640});
    await mockApi(page);
    await page.goto("/");
    const email = page.getByLabel("Email", {exact: true});
    const password = page.getByLabel("Password", {exact: true});
    const fox = page.locator(".pocket-stage .coach-fox");
    await email.fill(beta.email);
    await expect(fox).toHaveAttribute("data-pose", "tracking");

    // Simulate the space above the keyboard and the browser centring the active field.
    await page.setViewportSize({width: 320, height: 300});
    await page.keyboard.press("Tab");
    await expect(password).toBeFocused();
    await password.evaluate(field => field.scrollIntoView({block: "center"}));
    await expect(fox).toHaveAttribute("data-pose", "privacy");
    await expect(fox).toBeInViewport({ratio: 1});
    await expect(password).toBeInViewport({ratio: 1});
    const stage = await page.locator(".pocket-stage").boundingBox();
    const label = await page.locator('label[for="pocket-password"]').boundingBox();
    expect(stage.x).toBeGreaterThanOrEqual(label.x + label.width);
    expect(stage.y + stage.height).toBeLessThanOrEqual((await password.boundingBox()).y);

    await page.setViewportSize({width: 501, height: 800});
    const desktopStage = await page.locator(".pocket-stage").boundingBox();
    const title = await page.getByRole("heading", {name: "Welcome back"}).boundingBox();
    expect(desktopStage.y + desktopStage.height).toBeLessThanOrEqual(title.y);
    await expect(password).toBeFocused();
});

test("guest can record and replay locally, with no paid requests", async ({page, context}) => {
    await context.grantPermissions(["microphone"]);
    const calls = await mockApi(page);
    await page.goto("/");
    await page.getByRole("button", {name: "Browse lessons"}).click();
    await expect(page.getByText("Guest practice: recordings stay in your browser.")).toBeVisible();
    await page.getByRole("button", {name: /Practise passage:/}).first().click();
    await expect(page.getByText(/Your audio stays in this browser/)).toBeVisible();
    await page.getByRole("button", {name: "Listen to example"}).click();
    await expect(page.getByRole("button", {name: "Pause example"})).toBeVisible();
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

test("admins can open practice counts on demand and are excluded from them", async ({page}) => {
    await page.setViewportSize({width: 320, height: 740});
    const calls = await mockApi(page, admin);
    const summary = {
        windowDays: 30, activeTesters: 8, recordingStarts: 31, recordingTesters: 7,
        completedRecordings: 27, completingTesters: 7, retakes: 14, retakingTesters: 6,
        localRetakes: 5, localRetakeTesters: 3, guidedRetakes: 8, guidedRetakeTesters: 5,
        pronunciationChecks: 19, checkingTesters: 6, comparisonsAvailable: 7, comparisonReadyTesters: 5,
        comparisonReadyPlayers: 3, comparisonPlays: 12, comparisonTesters: 4,
        examplePlays: 37, exampleTesters: 8, returningSessions: 9, returningTesters: 5,
    };
    await page.goto("/");
    const open = page.getByRole("button", {name: "Practice analytics"});
    const close = page.getByRole("button", {name: "Close analytics"});
    await expect(open).toBeVisible();
    expect(calls).not.toContain("/admin/practice-activity");
    await open.click();
    await expect(page.getByRole("alert")).toContainText("Couldn’t load practice counts");
    await close.click();
    const empty = Object.fromEntries(Object.keys(summary).map(key => [key, 0]));
    let data = {...empty, windowDays: 30};
    await page.route("**/admin/practice-activity", route => route.fulfill({json: data}));
    await open.click();
    await expect(page.getByText("No beta practice yet in this period.")).toBeVisible();
    await close.click();
    data = summary;
    await open.click();
    const panel = page.getByRole("region", {name: "Practice analytics"});
    await expect(panel).toContainText("8 active testers · 5 returned");
    await expect(panel).toContainText("3 of 5 testers with a comparison available used Play both.");
    for (const [label, total, testers] of [
        ["Completed recordings", "27", "7"], ["Local retakes", "5", "3"], ["Guided retakes", "8", "5"],
        ["Pronunciation checks", "19", "6"], ["Comparisons available", "7", "5"], ["Play both", "12", "4"],
    ]) {
        await expect(panel.getByRole("row", {name: new RegExp(label)}).getByRole("cell")).toHaveText([total, testers]);
    }
    const headingLines = await panel.getByRole("columnheader").evaluateAll(headers => headers.map(header => {
        const text = document.createRange();
        text.selectNodeContents(header);
        return text.getClientRects().length;
    }));
    expect(headingLines).toEqual([1, 1, 1]);
    await panel.getByText("How we count practice").click();
    await expect(panel.getByText(/A local retake replaces/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await close.click();
    await page.locator(".practise-passage").click();
    await page.getByRole("button", {name: "Listen to example"}).click();
    await expect(page.getByRole("button", {name: "Pause example"})).toBeVisible();
    await page.getByRole("button", {name: "Pause example"}).click();
    expect(calls).not.toContain("/practice-activity");
    expect(calls).not.toContain("/antiforgery-token");
});

test("restored admin session bypasses login; sign out returns to login", async ({page}) => {
    await mockApi(page, admin);
    await page.goto("/");
    await expect(page.getByRole("button", {name: "Invite beta tester"})).toBeVisible();
    await page.getByRole("button", {name: "Sign out"}).click();
    await expect(page.getByRole("heading", {name: "Welcome back"})).toBeVisible();
});

test("reduced motion disables decorative movement; successful admin sign in keeps access", async ({page}) => {
    await page.emulateMedia({reducedMotion: "reduce"});
    await mockApi(page);
    await page.goto("/");
    await expect(page.locator(".fox-blink")).toHaveCSS("animation-name", "none");
    await page.getByLabel("Password", {exact: true}).focus();
    await expect(page.locator(".pocket-stage .coach-fox")).toHaveScreenshot("desktop-privacy.png");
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
    await page.getByRole("button", {name: "Practise passage: A rainy day"}).click();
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

const signup = "/#signup=sample-test-token";
const validPassword = "Test-password1!";

async function fillInvitation(page, password = validPassword) {
    await page.getByLabel("Email", {exact: true}).fill(beta.email);
    await page.getByLabel("New password", {exact: true}).fill(password);
    await page.getByLabel("Confirm password", {exact: true}).fill(password);
}

for (const width of [320, 390, 1280]) {
    test(`private invitation signs the tester in at ${width}px`, async ({page}) => {
        await page.setViewportSize({width, height: 844});
        const calls = await mockApi(page);
        await page.goto(signup);
        const fox = page.locator(".coach-fox");
        await expect(page.getByRole("heading", {name: "Welcome to AccentSteps"})).toBeVisible();
        await page.getByLabel("Email", {exact: true}).fill(beta.email);
        await expect(fox).toHaveAttribute("data-pose", "tracking");
        expect(new URL(page.url()).hash).toBe("");
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        for (const label of ["New password", "Confirm password"]) {
            const field = page.getByLabel(label, {exact: true});
            await field.fill(validPassword);
            await expect(fox).toHaveAttribute("data-pose", "privacy");
            await page.getByRole("button", {name: "Show " + label.toLowerCase()}).click();
            await expect(field).toHaveAttribute("type", "text");
            await expect(fox).toHaveAttribute("data-pose", "privacy");
            await field.press("Tab");
            await page.keyboard.press("Tab");
            await expect(field).toHaveAttribute("type", "password");
        }
        const buttonTop = () => page.locator(".pocket-submit").evaluate(el => el.getBoundingClientRect().top + scrollY);
        const initialTop = await buttonTop();
        const loginRequest = page.waitForRequest("**/auth/login");
        await page.getByRole("button", {name: "Create account"}).click();
        expect((await loginRequest).postDataJSON()).toEqual({email: beta.email, password: validPassword});
        await expect(fox).toHaveAttribute("data-pose", "thinking");
        await expect(fox).toHaveAttribute("data-pose", "celebrating");
        expect(await buttonTop()).toBe(initialTop);
        await expect(page.getByRole("status")).toContainText(beta.email);
        expect(calls.slice(calls.indexOf("/auth/invitations/accept"))).toEqual([
            "/auth/invitations/accept", "/antiforgery-token", "/auth/login", "/auth/me",
        ]);
        await page.reload();
        await expect(page.getByRole("status")).toContainText(beta.email);
    });
}

test("a failed automatic login offers manual sign-in without reusing the invitation", async ({page}) => {
    const calls = await mockApi(page);
    await page.goto(signup);
    await fillInvitation(page, "Other-password2!");
    await page.getByRole("button", {name: "Create account"}).click();
    await expect(page.getByRole("alert")).toContainText("Your account is ready");
    await page.getByRole("button", {name: "Continue to sign in"}).click();
    await expect(page.getByLabel("Email", {exact: true})).toHaveValue(beta.email);
    await expect(page.getByLabel("Password", {exact: true})).toHaveValue("");
    expect(calls.filter(path => path === "/auth/invitations/accept")).toHaveLength(1);
});

test("mismatch and rejected registration do not trigger login", async ({page}) => {
    const calls = await mockApi(page);
    await page.route("**/auth/invitations/accept", route =>
        route.fulfill({status: 422, json: {errors: ["Choose a stronger password."]}}));
    await page.goto(signup);
    await fillInvitation(page);
    const confirm = page.getByLabel("Confirm password", {exact: true});
    await confirm.fill("Does-not-match1!");
    const create = page.getByRole("button", {name: "Create account"});
    await create.click();
    await expect(page.getByRole("alert")).toContainText("don’t match");
    await confirm.fill(validPassword);
    await create.click();
    await expect(page.getByRole("alert")).toContainText("stronger password");
    await expect(create).toBeEnabled();
    expect(calls).not.toContain("/auth/login");
});

test("expired or reused invitations cannot submit", async ({page}) => {
    await mockApi(page);
    await page.route("**/auth/invitations/preview", route => route.fulfill({status: 400}));
    await page.goto(signup);
    await expect(page.getByRole("alert")).toContainText("expired or already used");
    await expect(page.getByRole("button", {name: "Create account"})).toHaveCount(0);
    await page.getByRole("button", {name: "Browse lessons"}).click();
    await expect(page.getByText(/Guest practice/)).toBeVisible();
});

test("restored admin session keeps the invitation unused", async ({page}) => {
    const calls = await mockApi(page, admin);
    await page.goto(signup);
    await expect(page.getByText(/already signed in/)).toBeVisible();
    await page.getByRole("button", {name: "Back to lessons"}).click();
    await expect(page.getByRole("button", {name: "Invite beta tester"})).toBeVisible();
    expect(calls).not.toContain("/auth/invitations/accept");
    expect(calls).not.toContain("/auth/login");
});

test("addressed invitations retain the assigned email and work with reduced motion", async ({page}) => {
    await page.emulateMedia({reducedMotion: "reduce"});
    await mockApi(page);
    await page.route("**/auth/invitations/preview", route => route.fulfill({json: {email: beta.email}}));
    await page.goto("/#invite=test-user&token=test-token");
    await expect(page.getByText(beta.email)).toBeVisible();
    await expect(page.getByLabel("Email", {exact: true})).toHaveCount(0);
    await page.getByLabel("New password", {exact: true}).fill(validPassword);
    await page.getByLabel("Confirm password", {exact: true}).fill(validPassword);
    const accepted = page.waitForRequest("**/auth/invitations/accept");
    await page.getByRole("button", {name: "Set password"}).click();
    expect((await accepted).postDataJSON()).not.toHaveProperty("email");
    await expect(page.getByRole("status")).toContainText(beta.email);
});

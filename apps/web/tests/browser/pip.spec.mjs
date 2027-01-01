import { expect, test } from "@playwright/test";

const beta = {email: "sam@example.invalid", isAdmin: false, isBetaTester: true};
const appointment = {
    practiceDate: "2027-01-02", targetLocale: "en-US", phoneme: "θ",
    explanation: "Time to review “three” and “thirty”. Try the same sound in “Thursday”.",
    words: [["three", 15], ["thirty", 16], ["Thursday", 8]].map(([word, exampleWordIndex], i) => ({
        wordId: word.toLowerCase(), word, kind: i === 2 ? "new" : "review", passageId: 5, exampleWordIndex, completed: false,
    })),
    passage: {id: 5, title: "Making an appointment", difficulty: "Intermediate"},
};
const starter = {
    ...appointment, words: [], phoneme: null, explanation: "Start with “A rainy day” and listen to the example.",
    passage: {id: 1, title: "A rainy day", difficulty: "Beginner"},
};
const button = (page, name) => page.getByRole("button", {name, exact: true});

async function home(page, {plan = structuredClone(appointment), remaining = 8, guest = false} = {}) {
    const calls = {uploads: [], completions: [], visits: 0};
    await page.context().grantPermissions(["microphone"]);
    await page.clock.setFixedTime(new Date("2027-01-02T09:00:00"));
    const browserOffset = await page.evaluate(() => -new Date().getTimezoneOffset());
    await page.route("**/auth/me", route => route.fulfill(guest ? {status: 401} : {json: beta}));
    await page.route("**/antiforgery-token", route => route.fulfill({json: {token: "test-token"}}));
    await page.route("**/practice-activity", route => route.fulfill({status: 204}));
    await page.route("**/recordings/usage", route => route.fulfill({json: {remaining}}));
    await page.route("**/recommendations/daily?**", route => {
        calls.visits++;
        const offset = new URL(route.request().url()).searchParams.get("utcOffsetMinutes");
        expect(offset).toBe(String(browserOffset));
        return route.fulfill({json: plan});
    });
    await page.route("**/recommendations/daily/complete", route => {
        const request = route.request();
        expect(request.method()).toBe("POST");
        expect(request.headers().requestverificationtoken).toBe("test-token");
        const body = request.postDataJSON();
        expect(body).toEqual({practiceDate: plan.practiceDate, wordId: expect.any(String), utcOffsetMinutes: expect.any(Number)});
        calls.completions.push(body.wordId);
        plan.words.find(item => item.wordId === body.wordId).completed = true;
        return route.fulfill({status: 204});
    });
    await page.route("**/feedback", route => {
        calls.uploads.push("feedback");
        return route.fulfill({status: 400});
    });
    await page.route("**/recordings", route => {
        calls.uploads.push(route.request().postDataBuffer().toString("latin1"));
        return route.fulfill({json: {message: "Pronunciation score: 89/100.", assessment: {words: []}}});
    });
    await page.goto("/");
    return calls;
}

async function preview(page, name) {
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (process.env.PIP_PREVIEW) {
        await page.screenshot({path: process.env.PIP_PREVIEW + "/" + name + ".png", animations: "disabled"});
    }
}

async function take(page, start = "Start recording") {
    await button(page, start).click();
    await expect(button(page, "Stop recording")).toBeVisible();
    await page.waitForTimeout(600);
    await button(page, "Stop recording").click();
    await expect(button(page, "Try again")).toBeEnabled();
}

test("today's focus uses real example clips and local takes, then resumes without a paid check", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const calls = await home(page);
    await expect(page.getByText("Good morning,", {exact: false})).toBeVisible();
    await expect(page.locator(".pip-list .pip-sound")).toHaveText(["th", "th", "Th"]);
    await expect(button(page, "Play three")).toBeEnabled();
    await preview(page, "pip-home");
    await button(page, "Play three").click();
    await expect.poll(() => page.locator(".pip-list audio").first().evaluate(audio => audio.currentTime)).toBeGreaterThan(0);
    await button(page, "Start practice").click();
    await expect(page.getByText("Word 1 of 3")).toBeVisible();
    await expect(page.locator(".pip-phrase")).toHaveText("around three thirty?");
    await page.getByLabel("Example speed").selectOption("slow");
    await expect(page.locator(".pip-track audio").first()).toHaveJSProperty("playbackRate", 0.75);
    await take(page);
    await expect.poll(() => calls.completions).toEqual(["three"]);
    await expect(page.locator(".pip-take audio")).toHaveJSProperty("playbackRate", 1);
    await button(page, "Play your take").click();
    await expect.poll(() => page.locator(".pip-take audio").evaluate(audio => audio.currentTime)).toBeGreaterThan(0);
    await preview(page, "pip-word");
    await take(page, "Try again");
    await button(page, "Next word").click();
    await expect(page.getByText("Word 2 of 3")).toBeVisible();
    await expect(button(page, "Play your take")).toHaveCount(0);
    await page.goBack();
    await expect(button(page, "Practise three, completed")).toBeVisible();
    await button(page, "Continue practice").click();
    await expect(page.getByText("Word 2 of 3")).toBeVisible();
    await button(page, "Next word").click();
    await button(page, "Finish practice").click();
    await expect(button(page, "Continue practice")).toBeVisible();
    expect(calls.uploads).toEqual([]);
    expect(calls.completions).toEqual(["three"]);
});

test("desktop opens the selected word, confirms live discard and checks only on request", async ({page}) => {
    await page.setViewportSize({width: 1440, height: 930});
    const calls = await home(page);
    await expect(button(page, "Play Thursday")).toBeEnabled();
    await preview(page, "pip-desktop");
    await button(page, "Practise Thursday, new").click();
    await expect(page.getByText("Word 3 of 3")).toBeVisible();
    await button(page, "Start recording").click();
    await button(page, "Back to today’s practice").click();
    await button(page, "Keep recording").click();
    await button(page, "Cancel").click();
    expect(calls.completions).toEqual([]);
    await take(page);
    await expect(page.getByText(/8 left today/)).toBeVisible();
    expect(calls.uploads).toEqual([]);
    await button(page, "Check pronunciation").click();
    await expect(page.getByText("Pronunciation score: 89/100.")).toBeVisible();
    expect(calls.uploads).toHaveLength(1);
    expect(calls.uploads[0]).toContain('name="passage"\r\n\r\nThursday');
    await button(page, "Finish practice").click();
    await page.getByRole("button", {name: /Try it in a passage/i}).click();
    await expect(page.getByRole("heading", {name: /Making an appointment/})).toBeVisible();
});

test("first day starts the actual suggested lesson, with the whole catalogue still available", async ({page}) => {
    await page.setViewportSize({width: 375, height: 812});
    const calls = await home(page, {plan: starter});
    await expect(page.locator(".pip-plan h2")).toHaveText("A rainy day");
    await expect(page.locator(".pip-list")).toHaveCount(0);
    await preview(page, "pip-starter");
    await button(page, "Open menu").click();
    await button(page, "Lessons").click();
    await expect(page.getByRole("heading", {name: "Choose your lesson"})).toBeInViewport();
    await button(page, "Start practice").click();
    await expect(page.getByRole("heading", {name: /A rainy day/})).toBeVisible();
    expect(calls.uploads).toEqual([]);
});

test("a mismatched audio index falls back to lessons and retry recovers an updated plan", async ({page}) => {
    const plan = structuredClone(appointment);
    plan.words[0].exampleWordIndex = 0;
    await home(page, {plan});
    await expect(page.getByText(/practice is unavailable/)).toBeVisible();
    await expect(button(page, "Practise passage: A rainy day")).toBeVisible();
    plan.words[0].exampleWordIndex = 15;
    plan.words.forEach(word => { word.completed = true; });
    await button(page, "Try again").click();
    await expect(button(page, "Practise again")).toBeVisible();
});

test("no allowance still permits local recording and playback", async ({page}) => {
    const calls = await home(page, {remaining: 0});
    await button(page, "Start practice").click();
    await take(page);
    await expect(page.getByText(/No checks left/)).toBeVisible();
    await expect(button(page, "Check pronunciation")).toHaveCount(0);
    await expect(button(page, "Play your take")).toBeEnabled();
    expect(calls.uploads).toEqual([]);
});

test("guests never request a personalized plan", async ({page}) => {
    const calls = await home(page, {guest: true});
    await button(page, "Browse lessons").click();
    await expect(button(page, "Practise passage: A rainy day")).toBeVisible();
    expect(calls.visits).toBe(0);
});

test("word-only plans never invent a sound and an active word stays stable across a day change", async ({page}) => {
    await page.setViewportSize({width: 320, height: 680});
    const plan = {
        ...structuredClone(appointment), phoneme: null, explanation: "Time to review “appointment”.",
        words: [{wordId: "appointment", word: "appointment", kind: "review", passageId: 5, exampleWordIndex: 6, completed: false}],
    };
    const calls = await home(page, {plan});
    await expect(page.getByRole("heading", {name: "Word review"})).toBeVisible();
    await expect(page.locator(".pip-sound")).toHaveCount(0);
    await preview(page, "pip-review");
    await button(page, "Start practice").click();
    await expect(page.locator(".pip-phrase")).toHaveText("make an appointment");
    await expect(page.locator(".pip-air")).toHaveCount(0);
    await preview(page, "pip-small");
    Object.assign(plan, starter, {practiceDate: "2027-01-03"});
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByRole("heading", {name: "appointment", exact: true})).toBeVisible();
    await button(page, "Finish practice").click();
    await expect(page.locator(".pip-plan h2")).toHaveText("A rainy day");
    expect(calls.completions).toEqual([]);
    expect(calls.uploads).toEqual([]);
});

test("a sound can be spelt differently and use a clip from another lesson", async ({page}) => {
    const plan = {
        ...structuredClone(appointment), phoneme: "s", explanation: "Time to review “city”.",
        words: [{wordId: "city", word: "city", kind: "review", passageId: 3, exampleWordIndex: 1, completed: false}],
    };
    await home(page, {plan});
    await expect(button(page, "Play city")).toBeEnabled();
    await expect(page.locator(".pip-list .pip-sound")).toHaveText("c");
    await button(page, "Start practice").click();
    await expect(page.locator(".pip-phrase")).toContainText("city lights");
    await expect(page.locator(".pip-cue")).toContainText("Keep the hiss steady");
});

test("checks recover without resending the take and failed completion never disables practice", async ({page}) => {
    const calls = await home(page);
    let attempts = 0;
    await page.route("**/recommendations/daily/complete", route => route.fulfill({status: 503}));
    await page.route("**/recordings", route => {
        attempts++;
        return route.abort();
    });
    await page.route("**/recordings/*", route => {
        if (route.request().url().endsWith("/usage")) return route.fallback();
        expect(route.request().method()).toBe("GET");
        return route.fulfill({json: {message: "Recovered", assessment: {words: []}}});
    });
    await button(page, "Start practice").click();
    await take(page);
    await expect(page.getByText(/Couldn’t save your progress/)).toBeVisible();
    await button(page, "Check pronunciation").click();
    await button(page, "Get result").click();
    await expect(page.getByText("Recovered", {exact: true})).toBeVisible();
    await button(page, "Next word").click();
    await expect(page.getByText("Word 2 of 3")).toBeVisible();
    expect(attempts).toBe(1);
    expect(calls.uploads).toEqual([]);
});

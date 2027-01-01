import { expect, test } from "@playwright/test";
import { passages } from "../../src/features/practice/passage.ts";

test.use({hasTouch: true});

const beta = {email: "tester@example.invalid", isAdmin: false, isBetaTester: true};
const word = {word: "rainy", accuracy: 61, startMs: 30, durationMs: 260, phonemes: [{phoneme: "r", accuracy: 56}]};

async function practice(page, {guest = false, tipReady, remaining = 8, lesson = "A rainy day", takes = [], activity = []} = {}) {
    const calls = [];
    await page.context().grantPermissions(["microphone"]);
    await page.addInitScript(() => {
        const getStream = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async constraints => {
            const stream = await getStream(constraints);
            window.lastTrack = stream.getAudioTracks()[0];
            return stream;
        };
    });
    await page.route("**/auth/me", route => route.fulfill(guest ? {status: 401} : {json: beta}));
    await page.route("**/antiforgery-token", route => route.fulfill({json: {token: "test-token"}}));
    await page.route("**/practice-activity", route => {
        const request = route.request();
        expect(guest).toBe(false);
        expect(request.method()).toBe("POST");
        expect(request.headers().requestverificationtoken).toBe("test-token");
        expect(request.headers()["content-type"]).toBe("application/json");
        activity.push(request.postDataJSON());
        return route.fulfill({status: 204});
    });
    await page.route("**/recordings/usage", route => {
        expect(guest).toBe(false);
        expect(route.request().method()).toBe("GET");
        return route.fulfill({json: {remaining}});
    });
    await page.route("**/recordings", route => {
        expect(route.request().method()).toBe("POST");
        if (remaining !== null) remaining--;
        calls.push("recording");
        return route.fulfill({json: {message: "Checked", assessment: {words: takes.shift() ?? [word]}}});
    });
    await page.route("**/feedback", async route => {
        calls.push("tip");
        await tipReady;
        return route.fulfill({json: {feedback: "Start slowly, then blend the sounds together."}});
    });
    await page.goto("/");
    if (guest) await page.getByRole("button", {name: "Browse lessons"}).click();
    await page.getByRole("button", {name: `Practise passage: ${lesson}`}).click();
    return calls;
}

const button = (page, name) => page.getByRole("button", {name, exact: true});

// Counts are independent, best-effort requests. Assert their exact payloads in any order.
async function expectActivity(events, ...actions) {
    await expect.poll(() => [...events].sort((a, b) => a.action.localeCompare(b.action)))
        .toEqual(actions.sort((a, b) => a.localeCompare(b)).map(action => ({action})));
}

async function recordTake(page, start = "Start recording", cue) {
    await button(page, start).click();
    await expect(button(page, "Stop recording")).toBeVisible();
    if (cue) {
        if (await page.locator(".stop-retake").count()) await expect(button(page, "Stop recording")).toHaveAccessibleDescription(cue);
        else await expect(page.locator(".recorder-caption strong")).toHaveText(cue);
    }
    // Give the fake microphone enough samples for the complete word clip.
    await page.waitForTimeout(750);
    await button(page, "Stop recording").click();
    await expect(page.getByRole("heading", {name: /^(Your|New) recording$/})).toBeVisible();
}

async function submitTake(page, start, cue) {
    await recordTake(page, start, cue);
    await button(page, "Check pronunciation").click();
    await expect(page.locator(".recording-review h2")).toHaveText("Your recording");
}

for (const width of [390, 1280]) {
    test(`stale history after reload keeps Lessons reachable in one click at ${width}px`, async ({page}) => {
        await page.setViewportSize({width, height: 844});
        await practice(page);
        await page.locator(".next-passage").click();
        await expect(page.locator("h1")).toHaveText("The mountain hike");
        await page.reload();
        await expect(page.locator("h1")).toHaveText("Choose your lesson");
        await page.goBack();
        await button(page, "Practise passage: Ordering coffee").click();
        await expect(page.locator("h1")).toHaveText("Ordering coffee");
        await button(page, "Back to lessons").click();
        await expect(page.locator("h1")).toHaveText("Choose your lesson");
        await page.goForward();
        await expect(page.locator("h1")).toHaveText("Ordering coffee");
        await page.goBack();
        await expect(page.locator("h1")).toHaveText("Choose your lesson");
    });

    test(`Back and Forward retrace passages and leave normally from Lessons at ${width}px`, async ({page}) => {
        await page.setViewportSize({width, height: 844});
        await page.goto("data:text/html,<title>Previous site</title>");
        await practice(page, {guest: true});
        const title = page.locator("h1");
        await page.locator(".next-passage").click();
        await expect(title).toHaveText("The mountain hike");
        await page.goBack();
        await expect(title).toHaveText("A rainy day");
        await page.goBack();
        await expect(title).toHaveText("Choose your lesson");
        await page.goForward();
        await expect(title).toHaveText("A rainy day");
        await page.goForward();
        await expect(title).toHaveText("The mountain hike");

        // The explicit Lessons link goes straight to the existing list entry.
        await button(page, "Back to lessons").click();
        await expect(title).toHaveText("Choose your lesson");
        await page.goBack();
        await expect(page).toHaveTitle("Previous site");
    });
}

test("history restores the lesson filter and scroll position and replaces an abandoned branch", async ({page}) => {
    await page.setViewportSize({width: 390, height: 540});
    await practice(page);
    await page.goBack();
    await button(page, "Intermediate").tap();
    const scroll = () => page.evaluate(() => window.scrollY);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const top = await scroll();
    expect(top).toBeGreaterThan(0);
    await button(page, "Practise passage: Making an appointment").tap();
    await expect(page.locator("h1")).toHaveText("Making an appointment");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const reading = await scroll();
    expect(reading).toBeGreaterThan(0);
    await page.locator(".next-passage").tap();
    await expect(page.locator("h1")).toHaveText("The mountain hike");
    await page.goBack();
    await expect(page.locator("h1")).toHaveText("Making an appointment");
    await expect.poll(scroll).toBe(reading);
    await page.goBack();
    await expect(button(page, "Intermediate")).toHaveAttribute("aria-pressed", "true");
    await expect.poll(scroll).toBe(top);
    await button(page, "Practise passage: The mountain hike").tap();
    await expect(page.locator("h1")).toHaveText("The mountain hike");
    await page.goForward();
    await expect(page.locator("h1")).toHaveText("The mountain hike");
    await page.goBack();
    await expect(page.locator("h1")).toHaveText("Choose your lesson");
});

test("after history eviction discarding releases the microphone and returns to Lessons", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const calls = await practice(page, {guest: true});
    // Outlast Chromium's session history, then revisit the previous passage.
    for (let i = 0; i < 53; i++) await page.locator(".next-passage").click();
    await expect(page.locator("h1")).toHaveText("Giving a work update");
    await page.goBack();
    await expect(page.locator("h1")).toHaveText("Making an appointment");
    const from = await page.evaluate(() => history.state);
    await button(page, "Start recording").tap();
    await expect(button(page, "Stop recording")).toBeVisible();
    await button(page, "Back to lessons").tap();
    await button(page, "Discard recording").tap();
    await expect.poll(() => page.evaluate(() => window.lastTrack.readyState)).toBe("ended");
    await expect(page.locator("h1")).toHaveText("Choose your lesson");
    await expect(page.locator(".session-recap")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => history.state)).not.toEqual(from);
    await button(page, "Practise passage: Ordering coffee").tap();
    await page.goBack();
    await expect(page.locator("h1")).toHaveText("Choose your lesson");
    expect(calls).toEqual([]);
});

test("a multi-step Back into stale history keeps the current take until discard", async ({page}) => {
    await practice(page, {guest: true});
    await page.locator(".next-passage").click();
    await page.reload();
    await button(page, "Practise passage: Ordering coffee").click();
    await button(page, "Start recording").click();
    await expect(button(page, "Stop recording")).toBeVisible();

    // Jump past the new Lessons entry into a visit from before the reload.
    await page.evaluate(() => history.go(-2));
    await button(page, "Keep recording").click();
    await expect(page.locator("h1")).toHaveText("Ordering coffee");
    expect(await page.evaluate(() => window.lastTrack.readyState)).toBe("live");
    await page.goBack();
    await button(page, "Discard recording").click();
    await expect.poll(() => page.evaluate(() => window.lastTrack.readyState)).toBe("ended");
    await expect(page.locator("h1")).toHaveText("Choose your lesson");
});

test("discard stops the microphone before a delayed history jump completes", async ({page}) => {
    const calls = await practice(page, {guest: true});
    await button(page, "Start recording").click();
    await expect(button(page, "Stop recording")).toBeVisible();
    await button(page, "Back to lessons").click();
    await page.evaluate(() => {
        const go = history.go.bind(history);
        history.go = delta => { window.finishTraversal = () => go(delta); };
    });
    await button(page, "Discard recording").click();
    await expect.poll(() => page.evaluate(() => window.lastTrack.readyState)).toBe("ended");
    await expect(page.locator("h1")).toHaveText("Choose your lesson");
    await page.evaluate(() => new Promise(resolve => {
        window.addEventListener("popstate", () => resolve(), {once: true});
        window.finishTraversal();
    }));
    await page.goForward();
    await expect(page.locator("h1")).toHaveText("A rainy day");
    await expect(button(page, "Start recording")).toBeEnabled();
    expect(calls).toEqual([]);
});

test("history protects the live microphone and discards only on explicit confirmation", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const calls = await practice(page);
    const track = () => page.evaluate(() => window.lastTrack.readyState);
    const confirm = page.getByRole("dialog", {name: "Discard this recording?"});
    await page.locator(".next-passage").click();
    await button(page, "Start recording").tap();
    await expect(button(page, "Stop recording")).toBeVisible();
    await page.goBack();
    await expect(confirm).toBeVisible();
    expect(await track()).toBe("live");
    await button(page, "Keep recording").tap();
    await expect(confirm).toBeHidden();
    await expect(page.locator("h1")).toHaveText("The mountain hike");
    await expect(button(page, "Stop recording")).toBeEnabled();
    await page.goBack();
    await button(page, "Discard recording").tap();
    await expect(page.locator("h1")).toHaveText("A rainy day");
    await expect.poll(track).toBe("ended");
    await button(page, "Start recording").tap();
    await expect(button(page, "Stop recording")).toBeVisible();
    await page.goForward();
    await expect(confirm).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(confirm).toBeHidden();
    expect(await track()).toBe("live");
    await button(page, "Back to lessons").tap();
    await button(page, "Discard recording").tap();
    await expect(page.locator("h1")).toHaveText("Choose your lesson");
    await expect.poll(track).toBe("ended");
    await expect(page.locator(".session-recap")).toHaveCount(0);
    expect(calls).toEqual([]);
});

test("history cannot reopen the menu over an active take", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const calls = await practice(page, {guest: true});
    const currentEntry = () => page.evaluate(() => history.state);
    const passage = await currentEntry();
    await button(page, "Open menu").tap();
    await button(page, "Close menu").tap();
    await button(page, "Start recording").tap();
    await expect(button(page, "Stop recording")).toBeVisible();
    await page.goForward();
    await expect.poll(currentEntry).toEqual(passage);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await page.evaluate(() => window.lastTrack.readyState)).toBe("live");
    await button(page, "Cancel take").tap();
    await page.goBack();
    await expect(page.locator("h1")).toHaveText("Choose your lesson");
    expect(calls).toEqual([]);
});

test("history keeps the recap without resurrecting audio, scores or checks", async ({page}) => {
    const calls = await practice(page);
    await submitTake(page);
    await expect(page.locator(".coaching-tip")).toContainText("Start slowly");
    await page.locator(".next-passage").click();
    await expect(page.locator("h1")).toHaveText("The mountain hike");
    await page.goBack();
    await expect(page.locator("h1")).toHaveText("A rainy day");
    await expect(button(page, "Start recording")).toBeEnabled();
    await expect(page.locator("#coach-feedback, .recording-review")).toHaveCount(0);
    await page.goBack();
    await expect(page.locator(".session-recap")).toContainText("1 passage · 1 take");
    await page.goForward();
    await expect(button(page, "Start recording")).toBeEnabled();
    await expect(page.locator("#coach-feedback, .recording-review")).toHaveCount(0);
    expect(calls).toEqual(["recording", "tip"]);
});

test("Stop previews locally, a retake can be cancelled or replaced and Next passage discards it", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const activity = [];
    const calls = await practice(page, {activity});
    const check = button(page, "Check pronunciation");
    const player = page.locator(".recorder-section audio");
    const seek = page.getByRole("slider", {name: "Seek in your recording"});
    await recordTake(page);
    const original = await player.getAttribute("src");
    await expect(check).toBeEnabled();
    await expect(page.locator(".check-cost")).toHaveText("Uses 1 check · 8 left today");
    await expect(page.locator(".pill-spinner, #coach-feedback, dialog[open]")).toHaveCount(0);
    expect(await page.evaluate(() => window.lastTrack.readyState)).toBe("ended");
    await expect(seek).toBeEnabled();
    await seek.press("ArrowRight");
    await expect(player).toHaveJSProperty("currentTime", 0.1);
    await button(page, "Play recording").click();
    await expect(player).toHaveJSProperty("paused", false);
    await button(page, "Record again").click();
    await page.getByRole("button", {name: /Cancel take/}).click();
    await expect(player).toHaveAttribute("src", original);
    await expect(check).toBeEnabled();
    await recordTake(page, "Record again");
    await expect(player).not.toHaveAttribute("src", original);
    await expect(page.locator(".check-cost")).toContainText("8 left today");
    await button(page, "Next passage").click();
    await expect(page.getByRole("heading", {name: "The mountain hike"})).toBeVisible();
    await expect(check).toHaveCount(0);
    await expect(player).toHaveCount(0);
    expect(calls).toEqual([]);
    await expectActivity(activity, "record", "complete", "retake", "retake", "completeLocal");
});

test("only Check pronunciation submits and collapses the same pill into a centred spinner", async ({page}) => {
    await page.setViewportSize({width: 320, height: 520});
    const calls = await practice(page, {lesson: "Making an appointment"});
    const gate = Promise.withResolvers();
    await page.route("**/recordings", async route => {
        calls.push("recording");
        await gate.promise;
        return route.fulfill({json: {message: "Checked", assessment: {words: [{...word, word: "three"}]}}});
    });
    await button(page, "Start recording").click();
    const stop = button(page, "Stop recording");
    await expect(stop).toBeVisible();
    await page.waitForTimeout(750);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const before = await stop.boundingBox();
    await stop.dblclick();
    const check = button(page, "Check pronunciation");
    await expect(check).toBeEnabled();
    expect(await check.boundingBox()).toEqual(before);
    expect(calls).toEqual([]);
    await check.dblclick();
    const spinner = page.locator(".pill-spinner");
    await expect(spinner).toBeVisible();
    await expect(spinner).toHaveCSS("animation-name", /spinner-turn/);
    await expect(page.locator(".record-pill")).toBeDisabled();
    await expect.poll(() => page.locator(".record-pill").evaluate(el =>
        parseFloat(getComputedStyle(el, "::before").width))).toBeCloseTo(before.height, 1);
    const ring = await spinner.boundingBox();
    expect(ring.x + ring.width/2).toBeCloseTo(before.x + before.width/2, 0);
    expect(ring.y + ring.height/2).toBeCloseTo(before.y + before.height/2, 0);
    await expect.poll(() => calls).toEqual(["recording"]);
    gate.resolve();
    await expect(page.locator("#coach-feedback")).toBeVisible();
    await expect(check).toHaveCount(0);
    await expect.poll(() => calls).toEqual(["recording", "tip"]);
});

test("local takes do not replace the first assessed take or consume the last check", async ({page}) => {
    await page.setViewportSize({width: 320, height: 640});
    await page.emulateMedia({reducedMotion: "reduce"});
    const activity = [];
    const calls = await practice(page, {activity, remaining: 2, takes: [[word], [{...word, accuracy: 90}]]});
    await submitTake(page);
    await recordTake(page, "Record again");
    await expect(page.locator(".check-cost")).toContainText("1 left today");
    await expect(page.locator(".focus-word")).toHaveCount(0);
    await expect(page.locator("#coach-feedback")).toContainText("First take");
    await expect(page.locator(".playback-row")).toBeVisible();
    await expect(page.locator(".retake-target")).toHaveText("rainy");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await submitTake(page, "Record again");
    await expect(page.locator(".focus-word-accuracy")).toHaveText("Word score 61% → 90%");
    await expect(button(page, "Play both")).toBeEnabled();
    await recordTake(page, "Record again");
    await expect(page.getByText(/No checks left today/)).toBeVisible();
    await expect(page.locator(".retake-target")).toHaveText("rainy");
    await expect(button(page, "Check pronunciation")).toHaveCount(0);
    await expect(button(page, "Play recording")).toBeEnabled();
    await expect(button(page, "Record again")).toBeEnabled();
    expect(calls).toEqual(["recording", "tip", "recording"]);
    await expectActivity(activity, "record", "complete", "check", "retake", "completeGuided",
        "retake", "completeGuidedLocal", "check", "comparisonReady", "retake", "completeGuided");
});

test("a balance refreshed after midnight enables checking without submitting the local take", async ({page}) => {
    await page.clock.install({time: new Date("2026-01-08T23:59:00Z")});
    const calls = await practice(page, {remaining: 0});
    await recordTake(page);
    const audio = page.locator(".recorder-section audio");
    const original = await audio.getAttribute("src");
    await expect(button(page, "Check pronunciation")).toHaveCount(0);
    await page.route("**/recordings/usage", route => route.fulfill({json: {remaining: 10}}));
    await page.clock.fastForward(62000);
    await expect(page.locator(".check-cost")).toHaveText("Uses 1 check · 10 left today");
    await expect(button(page, "Check pronunciation")).toBeEnabled();
    await expect(audio).toHaveAttribute("src", original);
    expect(calls).toEqual([]);
});

function uploadedTakeId(route) {
    const body = route.request().postDataBuffer().toString("latin1");
    return body.match(/name="takeId"\r\n\r\n([a-f0-9-]{36})\r\n/)[1];
}

test("a missing check allows explicit submission with the same ID and 429 keeps practice available", async ({page}) => {
    const activity = [];
    const calls = await practice(page, {activity});
    const ids = [];
    await page.route("**/recordings", route => {
        ids.push(uploadedTakeId(route));
        calls.push("recording");
        return route.fulfill({status: ids.length === 1 ? 503 : 429});
    });
    await page.route(/\/recordings\/[\da-f-]{36}$/, route => {
        expect(route.request().method()).toBe("GET");
        return route.fulfill({status: 404});
    });
    await recordTake(page);
    const original = await page.locator(".recorder-section audio").getAttribute("src");
    const check = button(page, "Check pronunciation");
    await check.click();
    await button(page, "Get result").click();
    await expect(page.getByText(/couldn’t find this check/)).toBeVisible();
    await expect(page.locator(".recorder-section audio")).toHaveAttribute("src", original);
    expect(calls).toEqual(["recording"]);
    await check.click();
    await expect(page.getByText(/No checks left today/)).toBeVisible();
    await recordTake(page, "Record again");
    await expect(check).toHaveCount(0);
    await expect(button(page, "Play recording")).toBeEnabled();
    expect(calls).toEqual(["recording", "recording"]);
    expect(ids[1]).toBe(ids[0]);
    await expectActivity(activity, "record", "complete", "retake", "completeLocal");
});

test("a lost response on the last check recovers feedback without uploading again", async ({page}) => {
    await page.setViewportSize({width: 320, height: 640});
    const activity = [];
    const calls = await practice(page, {activity, remaining: 2});
    await submitTake(page);
    await recordTake(page, "Record again");
    const player = page.locator(".recorder-section audio");
    const audio = await player.getAttribute("src");
    let id;
    await page.route("**/recordings", route => {
        id = uploadedTakeId(route);
        calls.push("recording");
        return route.abort("connectionreset");
    });
    let requests = 0;
    await page.route("**/recordings/usage", route => route.fulfill({json: {remaining: 0}}));
    await page.route(/\/recordings\/[\da-f-]{36}$/, route => {
        const request = route.request();
        expect(request.url()).toMatch(new RegExp("/recordings/" + id + "$"));
        expect(request.method()).toBe("GET");
        expect(request.postData()).toBeNull();
        if (++requests === 1) return route.fulfill({status: 202});
        return route.fulfill({json: {message: "Scored", assessment: {words: [{...word, accuracy: 90}]}}});
    });
    await button(page, "Check pronunciation").click();
    const recover = button(page, "Get result");
    await expect(recover).toBeEnabled();
    await expect(page.locator(".check-cost")).toHaveText("Won’t resend audio or use a check");
    await expect(player).toHaveAttribute("src", audio);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await recover.click();
    await expect(page.getByText(/check is still running/)).toBeVisible();
    await recover.click();
    await expect(page.locator(".focus-word-accuracy")).toHaveText("Word score 61% → 90%");
    await expect(button(page, "Play both")).toBeEnabled();
    await expect(player).toHaveAttribute("src", audio);
    await expectActivity(activity, "record", "complete", "check", "retake", "completeGuided", "check", "comparisonReady");
    expect(calls).toEqual(["recording", "tip", "recording"]);
    expect(requests).toBe(2);
    await button(page, "Back to lessons").click();
    await expect(page.getByText("1 passage · 2 takes", {exact: true})).toBeVisible();
});

test("a provider retry resends only the same take, counts once and stays available at zero", async ({page}) => {
    const activity = [];
    await practice(page, {activity, remaining: 1});
    await recordTake(page);
    const ids = [];
    await page.route("**/recordings/usage", route => route.fulfill({json: {remaining: 0}}));
    await page.route("**/recordings", route => {
        ids.push(uploadedTakeId(route));
        const retry = route.request().postDataBuffer().includes('name="retry"');
        expect(retry).toBe(ids.length === 2);
        const message = retry ? "No extra check was used." : "One check used. You can retry once for free.";
        return route.fulfill({json: {assessment: null, canRetry: !retry, message}});
    });
    await button(page, "Check pronunciation").click();
    const retry = button(page, "Retry check");
    await expect(retry).toBeEnabled();
    await expect(page.locator(".check-cost")).toHaveText("Resends audio · No extra check");
    await button(page, "Record again").click();
    await page.getByRole("button", {name: /Cancel take/}).click();
    await retry.click();
    await expect(page.getByText(/No extra check was used/)).toBeVisible();
    await expect(retry).toHaveCount(0);
    expect(ids).toEqual([ids[0], ids[0]]);
    await page.route("**/recordings/usage", route => route.fulfill({json: {remaining: 1}}));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await recordTake(page, "Record again");
    await button(page, "Check pronunciation").click();
    await expect(retry).toBeEnabled();
    expect(ids[2]).not.toBe(ids[0]);
    await expectActivity(activity, "record", "complete", "check", "retake", "retake", "complete", "check");
    await button(page, "Back to lessons").click();
    await expect(page.getByText("1 passage · 2 takes", {exact: true})).toBeVisible();
});

test("an accepted check counts even without a score, while a timed-out take only counts a start", async ({page}) => {
    const activity = [];
    await page.clock.install();
    await practice(page, {activity});
    await page.route("**/recordings", route =>
        route.fulfill({json: {message: "No speech detected.", assessment: null}}));
    await submitTake(page);
    await button(page, "Record again").click();
    await expect(button(page, "Stop recording")).toBeVisible();
    await page.waitForTimeout(500);
    await page.clock.fastForward(61000);
    await expect(page.getByText(/Recording stopped at 60 seconds/)).toBeVisible();
    await expectActivity(activity, "record", "complete", "check", "retake");
    await button(page, "Back to lessons").click();
    await expect(page.getByText("1 passage · 1 take", {exact: true})).toBeVisible();
});

test("failed starts are skipped and offline analytics cannot block practice", async ({page}) => {
    const activity = [];
    const calls = await practice(page, {activity});
    await page.evaluate(() => {
        const getStream = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = () => {
            navigator.mediaDevices.getUserMedia = getStream;
            return Promise.reject(new DOMException("Permission denied", "NotAllowedError"));
        };
        document.querySelector(".example-controls audio").play = () => Promise.reject(new Error("Unavailable"));
    });
    await button(page, "Listen to example").click();
    await expect(page.getByText(/Couldn’t play the example/)).toBeVisible();
    await button(page, "Start recording").click();
    await expect(page.getByText(/Could not start recording/)).toBeVisible();
    expect(activity).toEqual([]);
    await page.route("**/practice-activity", route => {
        activity.push(route.request().postDataJSON());
        return route.abort();
    });
    await submitTake(page);
    await button(page, "Play the example of “rainy”").click();
    await expect(page.locator(".word-player audio").last()).toHaveJSProperty("ended", true);
    await expectActivity(activity, "record", "complete", "check", "example");
    expect(calls).toEqual(["recording", "tip"]);
});

test("desktop content grows with the window and stays centred at 1440px", async ({page}) => {
    await practice(page, {guest: true});
    for (const width of [1280, 1536, 2560]) {
        await page.setViewportSize({width, height: 900});
        const left = await page.locator(".practice-card").boundingBox();
        const right = await page.locator(".recorder-section").boundingBox();
        const contentWidth = Math.min(width - 32, 1440);
        expect(left.x).toBe((width - contentWidth) / 2);
        expect(right.x + right.width - left.x).toBeCloseTo(contentWidth, 1);
        await expect(page.locator(".practice-header")).toHaveJSProperty("offsetWidth", width);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    }
    await button(page, "Back to lessons").click();
    expect(await page.locator(".passages").boundingBox()).toMatchObject({x: 560, width: 1440});
});

test("the six lessons form two desktop rows and a level filter shows a matching pair", async ({page}) => {
    await page.setViewportSize({width: 1366, height: 768});
    await page.route("**/auth/me", route => route.fulfill({json: beta}));
    await page.goto("/");
    const cards = page.getByRole("article");
    await expect(cards).toHaveCount(6);
    await expect(cards.first()).toContainText("Featured");
    await expect(cards.getByRole("heading")).toHaveText([
        "A rainy day", "The mountain hike", "The city at night",
        "Ordering coffee", "Making an appointment", "Giving a work update",
    ]);
    await page.locator(".lesson-card-image").evaluateAll(images => Promise.all(images.map(image => image.decode())));
    const first = await cards.first().boundingBox();
    const secondRow = await cards.nth(3).boundingBox();
    expect(secondRow.y).toBeGreaterThanOrEqual(first.y + first.height);
    for (let column = 0; column < 3; column++) {
        const top = await cards.nth(column).boundingBox();
        const bottom = await cards.nth(column + 3).boundingBox();
        expect(top.y).toBe(first.y);
        expect(top.width).toBeCloseTo(first.width, 1);
        expect(top.x).toBeGreaterThanOrEqual(first.x + column * first.width);
        expect(bottom).toMatchObject({x: top.x, width: top.width, y: secondRow.y});
    }
    await page.setViewportSize({width: 1280, height: 640});
    for (let column = 0; column < 3; column++) {
        await expect(cards.nth(column).getByRole("button")).toBeInViewport({ratio: 1});
    }

    await button(page, "Advanced").click();
    await expect(cards).toHaveCount(2);
    await expect(cards.first()).toContainText("21 words");
    await expect(cards.last()).toContainText("29 words");
    await button(page, "Practise passage: The city at night").click();
    await expect(page.getByRole("heading", {name: "The city at night"})).toBeVisible();
    await page.locator(".next-passage").click();
    await expect(page.getByRole("heading", {name: "Giving a work update"})).toBeVisible();
    await page.locator(".next-passage").click();
    await expect(page.getByRole("heading", {name: "The city at night"})).toBeVisible();
    await button(page, "Back to lessons").click();
    await expect(button(page, "Advanced")).toHaveAttribute("aria-pressed", "true");
    await expect(cards).toHaveCount(2);
    await button(page, "All levels").click();
    await expect(cards).toHaveCount(6);
});

test("the first mobile lesson blends each featured illustration behind the text before practice", async ({page}) => {
    await page.setViewportSize({width: 320, height: 640});
    await page.route("**/auth/me", route => route.fulfill({json: beta}));
    await page.goto("/");
    const card = page.getByRole("article");
    await expect(page.getByText("A little practice, every day.")).toBeVisible();
    await expect(page.getByRole("region", {name: "Session recap"})).toHaveCount(0);

    for (const lesson of passages.slice(0, 3)) {
        await button(page, lesson.difficulty).tap();
        const title = card.getByRole("heading", {name: lesson.title});
        const image = card.locator(".lesson-card-image");
        await expect(title).toBeVisible();
        await expect(image).toHaveAttribute("src", `/images/${lesson.image}`);
        await expect(image).toHaveCSS("mask-image", /linear-gradient/);
        const art = await image.boundingBox();
        const excerpt = await card.locator(".lesson-preview").boundingBox();
        expect(art.y).toBeLessThan((await title.boundingBox()).y);
        expect(art.y + art.height).toBeGreaterThan(excerpt.y + excerpt.height);
        await expect(card.getByRole("button")).toBeInViewport({ratio: 1});
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    }
});

test("lessons switch between the compact list and the desktop grid at 800px", async ({page}) => {
    await page.setViewportSize({width: 799, height: 844});
    await page.route("**/auth/me", route => route.fulfill({json: beta}));
    await page.goto("/");
    const more = page.getByRole("region", {name: "More lessons"});
    await expect(page.getByRole("heading", {name: "Featured lesson"})).toBeVisible();
    await expect(more.getByRole("button")).toHaveCount(5);
    await page.setViewportSize({width: 800, height: 844});
    await expect(more).toBeHidden();
    await expect(page.getByRole("article")).toHaveCount(6);
    await expect(page.locator(".lesson-card-image").first()).toHaveCSS("mask-image", "none");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(800);
    await page.setViewportSize({width: 390, height: 844});
    await expect(page.getByRole("article")).toHaveCount(1);
    await expect(more.getByRole("button")).toHaveCount(5);
    await button(page, "Beginner").tap();
    await expect(more.getByRole("button")).toHaveCount(1);
    await button(page, "Practise passage: Ordering coffee").tap();
    await expect(page.getByRole("heading", {name: "Ordering coffee"})).toBeVisible();
    await page.locator(".next-passage").tap();
    await expect(page.getByRole("heading", {name: "A rainy day"})).toBeVisible();
    await page.locator(".next-passage").tap();
    await expect(page.getByRole("heading", {name: "Ordering coffee"})).toBeVisible();
});

test("all levels cycles through every lesson with a playable example covering its final word", async ({page}) => {
    await practice(page, {guest: true});
    for (const {title, audio, exampleWords} of passages) {
        await expect(page.getByRole("heading", {name: title})).toBeVisible();
        const player = page.locator(".example-controls audio");
        await expect(player).toHaveAttribute("src", audio);
        await button(page, "Listen to example").click();
        await expect.poll(() => player.evaluate(element => element.currentTime)).toBeGreaterThan(0);
        const duration = await player.evaluate(element => element.duration);
        expect(duration * 1000).toBeGreaterThanOrEqual(exampleWords.at(-1)[2]);
        await page.locator(".next-passage").click();
    }
    await expect(page.getByRole("heading", {name: passages[0].title})).toBeVisible();
});

test("a new lesson pairs the right example phrase and clears it on a level-matched switch", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const appointment = score => ["around", "three", "thirty"].map((word, i) => ({
        word, startMs: 120 * i, durationMs: 110, accuracy: i === 1 ? score : 92,
        phonemes: [{phoneme: "θ", accuracy: 61}],
    }));
    const calls = await practice(page, {lesson: "The mountain hike", takes: [appointment(60), appointment(90)]});
    await button(page, "Back to lessons").click();
    await button(page, "Intermediate").click();
    await button(page, "Practise passage: Making an appointment").click();
    await submitTake(page);
    const example = page.locator(".word-player audio").last();
    await expect.poll(() => example.evaluate(a => a.duration)).toBeCloseTo(0.355, 2);
    await submitTake(page, "Record again");
    await expect(page.locator(".comparison-phrase")).toHaveText("around three thirty");
    await expect.poll(() => example.evaluate(a => a.duration)).toBeCloseTo(1.44, 2);
    await expect(button(page, "Play both")).toBeEnabled();
    await page.locator(".next-passage").click();
    await expect(page.getByRole("heading", {name: "The mountain hike"})).toBeVisible();
    await expect(page.locator("#coach-feedback")).toHaveCount(0);
    expect(calls).toEqual(["recording", "tip", "recording"]);
});

test("desktop keeps the passage in place as the recording panel becomes feedback", async ({page}) => {
    await page.setViewportSize({width: 1536, height: 864});
    await page.emulateMedia({colorScheme: "dark", reducedMotion: "reduce"});
    await practice(page);
    const passage = page.locator(".practice-text");
    const position = () => passage.boundingBox();
    const before = await position();
    const start = await button(page, "Start recording").boundingBox();
    expect(start.x).toBeGreaterThan(before.x + before.width);
    const seek = page.getByRole("slider", {name: "Seek in the example"});
    await expect(seek).toBeEnabled();
    expect((await seek.boundingBox()).y).toBeGreaterThan(before.y + before.height);
    await seek.press("ArrowRight");
    const audio = page.locator(".example-controls audio");
    await expect.poll(() => audio.evaluate(a => a.currentTime)).toBeCloseTo(0.1);
    await button(page, "Start recording").click();
    const stop = button(page, "Stop recording");
    await expect(stop).toBeVisible();
    expect(await stop.boundingBox()).toEqual(start);
    await expect(seek).toBeDisabled();
    await page.waitForTimeout(750);
    await stop.click();
    await button(page, "Check pronunciation").click();
    await expect(page.locator("#coach-feedback")).toBeVisible();
    await expect(seek).toHaveCount(0);
    expect(await position()).toEqual(before);
    const feedback = await page.locator("#coach-feedback").boundingBox();
    expect(feedback.x).toBeGreaterThan(before.x + before.width);
    for (const name of ["Record again", "Next passage"]) {
        const action = await button(page, name).boundingBox();
        expect(action.x + action.width).toBeLessThan(feedback.x);
    }
    for (const selector of [".main-content", ".practice-header", ".lesson-banner"]) {
        const bounds = await page.locator(selector).boundingBox();
        expect(bounds.x).toBe(0);
        expect(bounds.width).toBeCloseTo(1536, 1);
    }
    await page.setViewportSize({width: 390, height: 844});
    await expect(page.locator(".recorder-actions")).toHaveCSS("position", "fixed");
    expect((await page.locator("#coach-feedback").boundingBox()).y).toBeGreaterThan((await position()).y);
});

test("a guest can compare both players on desktop and return to the compact mobile controls", async ({page}) => {
    await page.setViewportSize({width: 800, height: 800});
    const calls = await practice(page, {guest: true});
    const before = await page.locator(".practice-text").boundingBox();
    await recordTake(page);
    await expect(button(page, "Check pronunciation")).toHaveCount(0);
    const seek = page.getByRole("slider", {name: "Seek in the example"});
    await expect(seek).toBeEnabled();
    expect(await page.locator(".practice-text").boundingBox()).toEqual(before);
    expect((await button(page, "Play recording").boundingBox()).x).toBeGreaterThan(before.x + before.width);
    await page.setViewportSize({width: 799, height: 800});
    await expect(seek).toHaveCount(0);
    await expect(button(page, "Listen to example")).toBeVisible();
    await expect(page.locator(".recorder-actions")).toHaveCSS("position", "fixed");
    expect(calls).toEqual([]);
});

test("cancel releases the mic without a check and a cancelled retake restores the original review", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const activity = [];
    const calls = await practice(page, {activity});
    const cancel = page.getByRole("button", {name: /Cancel take.*won’t use a check/});
    await button(page, "Start recording").click();
    await expect(button(page, "Listen to example")).toBeDisabled();
    await expect(button(page, "Slow examples to 0.75×")).toBeDisabled();
    await expect(button(page, "Stop recording")).toBeVisible();
    await expect(page.locator(".pill-recording")).toHaveCSS("opacity", "1");
    await expect(page.getByRole("timer")).toHaveCSS("opacity", "1");
    await expect(cancel).toBeInViewport();
    await cancel.click();
    await expect(button(page, "Start recording")).toBeFocused();
    expect(await page.evaluate(() => window.lastTrack.readyState)).toBe("ended");
    expect(calls).toEqual([]);

    await submitTake(page);
    const original = await page.locator(".recorder-section audio").getAttribute("src");
    const tip = page.getByText("Start slowly, then blend the sounds together.");
    await expect(tip).toBeVisible();
    await button(page, "Record again").click();
    await expect(cancel).toBeInViewport();
    await expect(tip).toBeVisible();
    await expect(button(page, "Play your recording of “rainy”")).toBeDisabled();
    await cancel.click();
    await expect(button(page, "Record again")).toBeFocused();
    await expect(page.locator(".recorder-section audio")).toHaveAttribute("src", original);
    await expect(tip).toBeVisible();
    await expect(page.locator(".focus-word[aria-pressed=true]")).toHaveText("rainy");
    await expect(button(page, "Play your recording of “rainy”")).toBeEnabled();
    expect(await page.evaluate(() => window.lastTrack.readyState)).toBe("ended");
    expect(calls).toEqual(["recording", "tip"]);
    await expectActivity(activity, "record", "record", "complete", "check", "retake");
});

test("tap to listen plays the selected occurrence and phrase locally with shared example speed", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const activity = [];
    const calls = await practice(page, {lesson: "Making an appointment", activity});
    let decodes = 0;
    await page.route("**/audio/making_an_appointment.mp3", route => {
        if (route.request().resourceType() === "fetch") decodes++;
        return route.continue();
    });
    const words = page.locator(".practice-text");
    const clip = page.locator(".listening-clip");
    const example = page.locator(".example-controls audio");
    const card = page.getByRole("region", {name: "Listening card"});
    const duration = () => clip.evaluate(a => a.duration);
    const thursday = button(page, "Thursday");
    await expect(card).toHaveCount(0);
    await expect(words).toHaveText(passages[4].text);
    await button(page, "Slow examples to 0.75×").tap();
    await thursday.tap();
    await expect(thursday).toHaveAttribute("aria-pressed", "true");
    await expect(card.getByRole("heading")).toHaveText("Thursday");
    await expect(card.locator(".listening-phrase")).toHaveText("for Thursday afternoon");
    await expect.poll(duration).toBeCloseTo(0.575, 2);
    await expect(clip).toHaveJSProperty("playbackRate", 0.75);
    await expect(clip).toHaveJSProperty("preservesPitch", true);
    await expect(clip).toHaveJSProperty("ended", true);
    await button(page, "Hear phrase").click();
    await expect.poll(duration).toBeCloseTo(1.5, 2);
    await expect(words.locator("[data-phrase]")).toHaveText(["for", "Thursday", "afternoon"]);
    await expect(words.locator("[data-speaking]")).toHaveCount(1);
    await button(page, "Listen to example").click();
    await expect(clip).toHaveJSProperty("paused", true);
    await expect(example).toHaveJSProperty("paused", false);
    await expect(words.locator("[data-phrase]")).toHaveCount(0);
    await button(page, "Hear word").click();
    await expect(example).toHaveJSProperty("paused", true);
    await expect.poll(duration).toBeCloseTo(0.575, 2);
    await expect(clip).toHaveJSProperty("ended", true);
    await button(page, "I").last().press("Enter");
    await expect.poll(duration).toBeCloseTo(0.17, 2);
    await expect(card.locator(".listening-phrase")).toHaveText("I can come");
    await button(page, "Close listening card").click();
    await expect(card).toHaveCount(0);
    await expect(button(page, "I").last()).toBeFocused();
    await thursday.tap();
    await expect.poll(duration).toBeCloseTo(0.575, 2);
    expect(decodes).toBe(1);
    expect(await page.evaluate(() => window.lastTrack)).toBeUndefined();
    expect(calls).toEqual([]);
    await expectActivity(activity, "example");
});

test("recording interrupts listening, cancel restores it and completed takes keep their normal review", async ({page}) => {
    await page.setViewportSize({width: 320, height: 740});
    const activity = [];
    const calls = await practice(page, {activity});
    await button(page, "rainy").tap();
    await button(page, "Hear phrase").tap();
    const clip = page.locator(".listening-clip");
    await expect(clip).toHaveJSProperty("paused", false);
    await button(page, "Start recording").tap();
    await expect(clip).toHaveJSProperty("paused", true);
    await expect(page.locator("#retake-cue")).toHaveText("Focus on “rainy”");
    await expect(page.locator(".listen-word, .listening-card")).toHaveCount(0);
    await page.getByRole("button", {name: /Cancel take/}).tap();
    await expect(button(page, "Hear word")).toBeEnabled();
    await expect(clip).toHaveJSProperty("paused", true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await recordTake(page, "Start recording", "Focus on “rainy”");
    await expect(page.locator(".listen-word, .listening-card, .retake-target")).toHaveCount(0);
    expect(calls).toEqual([]);
    await button(page, "Check pronunciation").click();
    await expect(page.locator(".focus-word")).toHaveText("rainy");
    await expect(page.locator("#coach-feedback")).toBeVisible();
    await expect(page.locator(".listening-card")).toHaveCount(0);
    await expectActivity(activity, "record", "record", "complete", "check");
    expect(calls).toEqual(["recording", "tip"]);
});

test("guest listening keeps only the last rapid tap and stops on a passage switch", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await page.emulateMedia({reducedMotion: "reduce"});
    const calls = await practice(page, {guest: true, lesson: "Making an appointment"});
    const clip = page.locator(".listening-clip");
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    await page.route("**/audio/making_an_appointment.mp3", async route => {
        await pending;
        await route.continue();
    });
    await button(page, "three").tap();
    await button(page, "Thursday").tap();
    await button(page, "appointment").tap();
    release();
    await expect.poll(() => clip.evaluate(a => a.duration)).toBeCloseTo(0.67, 2);
    await expect(page.locator(".listening-card h2")).toHaveText("appointment");
    await page.setViewportSize({width: 800, height: 844});
    await expect(page.locator(".listening-card")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(800);
    await button(page, "Hear phrase").click();
    await expect(clip).toHaveJSProperty("paused", false);
    await page.locator(".next-passage").click();
    await expect(clip).toHaveJSProperty("paused", true);
    await expect(page.locator(".listening-card")).toHaveCount(0);
    await button(page, "first").click();
    await expect.poll(() => clip.evaluate(a => a.duration)).toBeCloseTo(0.33, 2);
    await expect(page.locator(".listening-phrase")).toHaveText("the first round");
    expect(calls).toEqual([]);
});

test("a clip that finishes loading after recording starts stays silent", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const calls = await practice(page, {guest: true, lesson: "Making an appointment"});
    const gate = Promise.withResolvers();
    const loading = Promise.withResolvers();
    await page.route("**/audio/making_an_appointment.mp3", async route => {
        loading.resolve();
        await gate.promise;
        await route.continue();
    });
    await button(page, "Thursday").tap();
    await loading.promise;
    const before = await button(page, "Thursday").boundingBox();
    await button(page, "Start recording").tap();
    await expect(button(page, "Stop recording")).toBeVisible();
    gate.resolve();
    const mark = page.locator(".retake-target");
    await expect(mark).toHaveText("Thursday");
    expect(Math.abs((await mark.boundingBox()).y - before.y)).toBeLessThan(12);
    await button(page, "Cancel take").tap();
    await expect(button(page, "Hear word")).toBeVisible();
    await expect(page.locator(".listening-clip")).toHaveJSProperty("paused", true);
    await button(page, "Hear phrase").click();
    await expect.poll(() => page.locator(".listening-clip").evaluate(a => a.duration)).toBeCloseTo(1.5, 2);
    expect(calls).toEqual([]);
});

test("a missing example leaves the cue and guest microphone usable", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const calls = await practice(page, {guest: true});
    await page.route("**/audio/rainy_day.mp3", route => route.fulfill({status: 404}));
    await button(page, "rainy").click();
    await expect(page.getByText(/Couldn’t play that clip/)).toBeVisible();
    await expect(page.locator(".listening-hint")).toContainText("rainy");
    await recordTake(page);
    expect(calls).toEqual([]);
});

test("slow examples share a pitch-preserving speed and never slow the learner's take", async ({page}) => {
    await page.setViewportSize({width: 1280, height: 900});
    const activity = [];
    const calls = await practice(page, {activity});
    const passage = page.locator(".example-controls audio");
    const toggle = page.locator(".example-controls .example-speed");
    await toggle.click();
    await button(page, "Listen to example").click();
    await expect(passage).toHaveJSProperty("paused", false);
    await expect(passage).toHaveJSProperty("playbackRate", 0.75);
    await expect(page.locator(".recorder-coach .fox-notes")).toHaveCSS("animation-name", "fox-notes");
    await expect(passage).toHaveJSProperty("preservesPitch", true);
    await expect.poll(() => activity).toEqual([{action: "example"}]);
    await button(page, "Pause example").click();
    await button(page, "Listen to example").click();
    await expect(passage).toHaveJSProperty("paused", false);
    await submitTake(page);
    await expect(passage).toHaveJSProperty("paused", true);
    const players = page.locator(".word-player audio");
    const wordToggle = page.locator(".word-player .example-speed");
    await expect(wordToggle).toBeEnabled();
    await expect(wordToggle).toHaveAttribute("aria-pressed", "true");
    const waves = page.locator(".word-waveform");
    await expect(waves).toHaveCount(2);
    const [first, second] = await waves.evaluateAll(elements =>
        elements.map(el => [el.getBoundingClientRect().left, el.clientWidth]));
    expect(first).toEqual(second);
    expect(first[1]).toBeGreaterThan(0);
    await expect(players.first()).toHaveJSProperty("playbackRate", 1);
    await expect(page.locator(".recorder-section audio")).toHaveJSProperty("playbackRate", 1);
    await expect(players.last()).toHaveJSProperty("playbackRate", 0.75);
    await expect(players.last()).toHaveJSProperty("preservesPitch", true);
    await button(page, "Play the example of “rainy”").click();
    await expect(players.last()).toHaveJSProperty("paused", false);
    // Sample during the clip. Waiting for the notes to disappear would also pass after it ends.
    expect(await page.locator("#coach-feedback .fox-notes").evaluate(notes => getComputedStyle(notes).animationName)).toBe("none");
    await expect.poll(() => players.last().evaluate(a => a.duration)).toBeCloseTo(0.58, 2);
    await expect(page.locator(".word-player:last-child use")).toHaveAttribute("style", /clip-path/);
    await expect(players.last()).toHaveJSProperty("ended", true);
    await button(page, "Play your recording of “rainy”").click();
    await expect(players.first()).toHaveJSProperty("ended", true);
    await wordToggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(passage).toHaveJSProperty("playbackRate", 1);
    await expectActivity(activity, "example", "record", "complete", "check", "example");
    await expect(players.last()).toHaveJSProperty("playbackRate", 1);
    expect(calls).toEqual(["recording", "tip"]);
});

test("guest can seek locally with touch or keyboard and cancel a retake with reduced motion", async ({page}) => {
    await page.setViewportSize({width: 320, height: 640});
    await page.emulateMedia({reducedMotion: "reduce"});
    const calls = await practice(page, {guest: true});
    await recordTake(page);
    await expect(button(page, "Check pronunciation")).toHaveCount(0);
    const seek = page.getByRole("slider", {name: "Seek in your recording"});
    await expect(seek).toBeEnabled();
    await seek.tap();
    const recording = page.locator(".recorder-section audio");
    await expect.poll(() => recording.evaluate(a => a.currentTime)).toBeGreaterThan(0.1);
    await seek.press("Home");
    await expect(recording).toHaveJSProperty("currentTime", 0);
    await seek.press("ArrowRight");
    await expect(recording).toHaveJSProperty("currentTime", 0.1);
    await button(page, "Record again").click();
    await expect(button(page, "Cancel take")).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await button(page, "Cancel take").click();
    await expect(button(page, "Play recording")).toBeVisible();
    expect(calls).toEqual([]);
});

test("a late mobile coaching tip does not pull the reader back down", async ({page}) => {
    await page.setViewportSize({width: 390, height: 680});
    await page.emulateMedia({reducedMotion: "reduce"});
    let release;
    const tipReady = new Promise(resolve => { release = resolve; });
    await practice(page, {tipReady});
    await submitTake(page);
    await expect(page.getByText("Getting your pronunciation tip…")).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    release();
    await expect(page.getByText("Start slowly, then blend the sounds together.")).toBeVisible();
    expect(await page.evaluate(() => scrollY)).toBe(0);
});

test("a repeated word gets coaching for the weaker reading and keeps its tip without pairing", async ({page}) => {
    const stronger = {...word, accuracy: 69, phonemes: [{phoneme: "eɪ", accuracy: 63}]};
    const weaker = {...word, startMs: 340, accuracy: 51};
    const calls = await practice(page, {takes: [
        [stronger, weaker], [word], [stronger, {...weaker, accuracy: 48, phonemes: stronger.phonemes}],
    ]});
    const card = page.locator("#coach-feedback");
    const tip = card.getByText("Start slowly, then blend the sounds together.");
    const prompt = card.getByRole("heading", {name: "Practise the “r” in “rainy”"});

    await submitTake(page);
    await expect(card.locator(".focus-word-accuracy")).toHaveText("Word score 51%");
    await expect(prompt).toBeVisible();
    await expect(tip).toBeVisible();
    await expect(button(page, "Play your recording of “rainy”")).toBeEnabled();

    // A repeated reading can't anchor a retake. Establish a clean baseline.
    await submitTake(page, "Record again", "I’m listening");
    await expect(button(page, "Play both")).toHaveCount(0);
    await submitTake(page, "Record again");
    await expect(card.locator(".focus-word-accuracy")).toHaveText("Word score 48%");
    await expect(prompt).toBeVisible();
    await expect(tip).toBeVisible();
    await expect(button(page, "Play both")).toHaveCount(0);
    expect(calls).toEqual(["recording", "tip", "recording", "recording"]);
});

test("guided retakes follow the chosen word through local playback without more checks or tips", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const calls = await practice(page, {lesson: "The mountain hike",
        takes: [hike(60, 90, 68), hike(62, 100, 91)]});
    const target = page.locator(".practice-text .retake-target");
    const stop = button(page, "Stop recording");
    const again = button(page, "Record again");
    const cancel = page.getByRole("button", {name: /Cancel take/});
    await submitTake(page);
    await expect(page.locator(".feedback-word")).toHaveText("through");

    const originalButtons = await again.boundingBox();
    await again.click();
    await expect(stop).toHaveAccessibleDescription("Focus on the “th” in “through”");
    expect(await stop.boundingBox()).toEqual(originalButtons);
    await expect(target).toHaveText("through");
    await expect(target).toHaveCSS("text-decoration-line", "underline");
    await expect(page.getByRole("timer")).toBeVisible();
    await cancel.click();
    await expect(target).toHaveCount(0);
    await expect(page.locator(".focus-word[aria-pressed=true]")).toHaveText("through");

    await page.getByRole("button", {name: /challenging, 68%/}).click();
    await expect.poll(() => calls).toEqual(["recording", "tip", "tip"]);
    await again.click();
    await expect(stop).toHaveAccessibleDescription("Focus on the “ch” in “challenging”");
    await expect(target).toHaveText("challenging");
    await expect(page.locator(".focus-word")).toHaveCount(0);
    await page.waitForTimeout(750);
    const before = await stop.boundingBox();
    await stop.click();
    const check = button(page, "Check pronunciation");
    await expect(check).toBeEnabled();
    expect(await again.boundingBox()).toEqual(before);
    const checkBox = await check.boundingBox();
    expect(checkBox.y + checkBox.height).toBeLessThanOrEqual(before.y);
    await button(page, "Play recording").click();
    await expect(target).toHaveText("challenging");
    await expect(page.locator("#coach-feedback")).toContainText("First take");
    await expect(page.locator(".recording-review h2")).toHaveText("New recording");
    await again.click();
    await expect(stop).toHaveAccessibleDescription("Focus on the “ch” in “challenging”");
    await cancel.click();
    await expect(target).toHaveText("challenging");
    await expect(check).toBeEnabled();
    expect(calls).toEqual(["recording", "tip", "tip"]);

    await check.click();
    await expect(target).toHaveCount(0);
    await expect(page.locator(".feedback-word")).toHaveText("challenging");
    await expect(page.locator(".focus-word-accuracy")).toHaveText("Word score 68% → 91%");
    await expect(button(page, "Play both")).toBeEnabled();
    expect(calls).toEqual(["recording", "tip", "tip", "recording"]);
});

test("a pending tip stays on the original sound through a weak retake and a later win", async ({page}) => {
    await page.setViewportSize({width: 320, height: 640});
    const gate = Promise.withResolvers();
    const rainy = (accuracy, r, ay) => ({...word, accuracy,
        phonemes: [{phoneme: "ɹ", accuracy: r}, {phoneme: "eɪ", accuracy: ay}]});
    const calls = await practice(page, {tipReady: gate.promise, takes: [
        [rainy(60, 42, 91)], [rainy(71, 85, 52)], [rainy(90, 92, 83)],
    ]});
    await submitTake(page);
    const card = page.locator("#coach-feedback");
    await expect(card.getByRole("heading", {name: "Practise the “r” in “rainy”"})).toBeVisible();
    await submitTake(page, "Record again");
    const cue = card.locator(".listening-cue");
    await expect(cue).toContainText("“r” sound");
    gate.resolve();
    await expect(card.getByText("Start slowly, then blend the sounds together.")).toBeVisible();
    await expect(card).not.toContainText("“ay”");
    await submitTake(page, "Record again", "Focus on the “r” in “rainy”");
    await expect(card.locator("#feedback-title")).toHaveText("Your score improved");
    await expect(cue).toContainText("“r” sound");
    await expect(card.locator(".next-practice-word")).toHaveCount(0);
    await expect(card.locator(".coaching-tip")).toHaveCount(0);
    expect(calls).toEqual(["recording", "tip", "recording", "recording"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("retry keeps the original sound and a quota limit leaves the example available", async ({page}) => {
    await practice(page, {takes: [[word], [{...word, phonemes: [{phoneme: "eɪ", accuracy: 47}]}]]});
    const requests = [];
    await page.route("**/feedback", route => {
        requests.push(route.request().postDataJSON().focusWord);
        return route.fulfill({status: requests.length === 1 ? 503 : 429});
    });
    await submitTake(page);
    const retry = button(page, "Try again");
    await expect(retry).toBeVisible();
    await submitTake(page, "Record again");
    await expect(retry).toBeVisible();
    expect(requests).toEqual([word]);
    await retry.click();
    await expect(page.getByText(/You’ve used today’s 30 feedback requests/)).toBeVisible();
    await expect(retry).toHaveCount(0);
    await expect(button(page, "Play the example of “rainy”")).toBeEnabled();
    expect(requests).toEqual([word, word]);
});

test("no sound data gives a playable fallback and a new passage gets its own target", async ({page}) => {
    const calls = await practice(page, {takes: [[{...word, phonemes: []}], [word], [
        { ...word, word: "the", accuracy: 97 }, { ...word, word: "trail", accuracy: 92 },
        { ...word, word: "was", accuracy: 91 },
        { ...word, word: "challenging", phonemes: [{phoneme: "tʃ", accuracy: 51}] },
    ]]});
    await submitTake(page);
    await expect(page.getByText("Listen to the example and try matching it.")).toBeVisible();
    await expect(button(page, "Play the example of “rainy”")).toBeEnabled();
    expect(calls).toEqual(["recording"]);
    await submitTake(page, "Record again", "Focus on “rainy”");
    await expect(page.locator(".listening-cue")).toContainText("“r” sound");
    await recordTake(page, "Record again");
    await expect(page.locator(".retake-target")).toHaveText("rainy");
    await page.getByRole("button", {name: /Next passage/}).click();
    await expect(page.locator(".retake-target")).toHaveCount(0);
    await submitTake(page, "Start recording", "I’m listening");
    await expect(page.getByRole("heading", {name: "Practise the “ch” in “challenging”"})).toBeVisible();
    expect(calls).toEqual(["recording", "recording", "tip", "recording", "tip"]);
});

function hike(accuracy, step, other = 95) {
    return ["challenging", "broke", "through", "the", "clouds"].map((word, i) => ({
        word, startMs: i * step, durationMs: step - 10,
        accuracy: word === "through" ? accuracy : word === "challenging" ? other : 92,
        phonemes: [{phoneme: word === "through" ? "θ" : "tʃ", accuracy: 61}],
    }));
}

test("CoachFox keeps the scarf and smile visible with reduced motion", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await page.emulateMedia({reducedMotion: "reduce"});
    const gate = Promise.withResolvers();
    await practice(page, {tipReady: gate.promise, takes: [[word], [{...word, accuracy: 90}]]});
    await button(page, "Start recording").click();
    const listening = page.locator(".recorder-coach .coach-fox[data-pose=listening]");
    await expect(listening).toHaveScreenshot("mobile-listening.png");
    await button(page, "Stop recording").click();
    await button(page, "Check pronunciation").click();
    const fox = page.locator("#coach-feedback .coach-fox");
    await expect(fox).toHaveAttribute("data-pose", "thinking");
    await expect(fox).toHaveScreenshot("mobile-thinking.png");
    gate.resolve();
    await expect(fox).toHaveAttribute("data-pose", "coaching");
    await page.setViewportSize({width: 1280, height: 900});
    await expect(fox).toHaveScreenshot("desktop-coaching.png");
    await submitTake(page, "Record again");
    await expect(fox).toHaveAttribute("data-pose", "celebrating");
    await expect(fox.locator(".fox-jump")).toHaveCSS("animation-name", "none");
    await expect(page.locator(".improved-word")).toHaveCSS("animation-name", "none");
    await expect(fox).toHaveScreenshot("desktop-celebrating.png");
});

test("CoachFox celebrates a fresh gain once, even if a retake is cancelled", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const calls = await practice(page, {
        lesson: "The mountain hike",
        takes: [hike(60, 90, 65), hike(90, 100, 65), hike(90, 100, 88)],
    });
    await submitTake(page);
    // Freeze the leap at its apex without depending on the machine's frame rate.
    const freeze = await page.addStyleTag({content: `
        .coach-fox[data-pose="celebrating"] * { animation-play-state: paused !important; }
    `});
    await submitTake(page, "Record again");
    const fox = page.locator("#coach-feedback .coach-fox");
    const through = page.getByRole("button", {name: /through, improved/});
    await expect(through).toHaveCSS("animation-name", "mint-wipe");
    await expect(fox.locator(".fox-jump")).toHaveCSS("animation-name", "fox-leap");
    await fox.evaluate(svg => {
        for (const animation of svg.getAnimations({subtree: true})) animation.currentTime = 370;
    });
    await expect(fox).toHaveScreenshot("mobile-jump.png", {animations: "allow"});
    await freeze.evaluate(style => style.remove());
    await button(page, "Record again").click();
    await page.getByRole("button", {name: /Cancel take/}).click();
    await expect(through).toHaveAttribute("aria-pressed", "true");
    await expect(through).toHaveCSS("animation-name", "none");
    await expect(fox).toHaveAttribute("data-pose", "coaching");

    await page.getByRole("button", {name: /challenging, 65%/}).click();
    await submitTake(page, "Record again");
    await expect(fox).toHaveAttribute("data-pose", "celebrating");
    await expect(page.getByRole("button", {name: /challenging, improved/})).toHaveCSS("animation-name", "mint-wipe");
    await expect(through).toHaveCSS("animation-name", "none");
    expect(calls).toEqual(["recording", "tip", "recording", "tip", "recording"]);
});

test("the practised phrase plays first and latest, survives a third take and clears on navigation", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const activity = [];
    const calls = await practice(page, {
        activity, lesson: "The mountain hike",
        takes: [hike(60, 90), hike(90, 110, 54), hike(88, 100, 54), [word]],
    });
    await submitTake(page);
    const feedback = page.locator("#coach-feedback");
    const fox = feedback.locator(".coach-fox");
    await expect(feedback.locator(".feedback-word")).toHaveText("through");
    await expect(feedback.getByRole("heading", {name: "Worth another try"})).toBeVisible();
    await expect(feedback.getByRole("heading", {name: "Practise the “th” in “through”"})).toBeVisible();
    await submitTake(page, "Record again");
    const both = button(page, "Play both");
    await expect(both).toBeEnabled();
    await expect(feedback.locator(".comparison-phrase")).toHaveText("broke through the clouds");
    await expect(feedback.locator("mark")).toHaveText("through");
    await expect(feedback.locator(".listening-cue")).toContainText("airflow");
    await expect(feedback.getByRole("heading", {name: "Your score improved"})).toBeVisible();
    await expect(feedback.locator(".focus-word-accuracy")).toHaveText("Word score 60% → 90%");
    await expect(fox).toHaveAttribute("data-pose", "celebrating");
    await expect(page.locator(".improved-word")).toHaveAttribute("aria-pressed", "true");
    const players = page.locator(".word-player audio");
    const joined = page.locator(".play-both-row audio");
    const duration = locator => expect.poll(() => locator.evaluate(a => a.duration));
    await duration(players.first()).toBeCloseTo(0.35, 2);
    await duration(players.nth(1)).toBeCloseTo(0.43, 2);
    await duration(players.last()).toBeCloseTo(1.305, 2);
    await duration(joined).toBeCloseTo(1.18, 2);
    await both.click();
    await expect(button(page, "Stop both")).toBeVisible();
    await expect(feedback.locator(".word-player").first().locator("use")).toHaveAttribute("style", /clip-path/);
    await expect(joined).toHaveJSProperty("ended", true);
    await expect(fox.locator(".fox-happy")).toHaveCSS("opacity", "1");
    await expect(fox.locator(".fox-open")).toHaveCSS("opacity", "0");
    await expectActivity(activity, "record", "complete", "check",
        "retake", "completeGuided", "check", "comparisonReady", "comparison");
    await both.click();
    await button(page, "Stop both").click();
    await expect(joined).toHaveJSProperty("paused", true);
    await both.click();
    await button(page, "Play the example of “broke through the clouds”").click();
    await expect(joined).toHaveJSProperty("paused", true);
    await expect(players.last()).toHaveJSProperty("paused", false);
    expect(calls).toEqual(["recording", "tip", "recording"]);

    const next = feedback.getByRole("button", {name: /Ready to practise.*challenging/});
    await expect(next).toBeVisible();
    await next.focus();
    await page.keyboard.press("Enter");
    await expect(feedback).toBeFocused();
    await expect(next).toHaveCount(0);
    await expect(page.locator(".focus-word[aria-pressed=true]")).toHaveText("challenging");
    await expect(feedback.locator(".feedback-word")).toHaveText("challenging");
    await expect(fox).toHaveAttribute("data-pose", "coaching");
    await expect(feedback.locator(".listening-cue")).toContainText("“ch”");
    await page.locator(".improved-word").click();
    await expect(both).toBeEnabled();
    await expect(fox).toHaveAttribute("data-pose", "coaching");
    await expect(page.locator(".improved-word")).toHaveCSS("animation-name", "none");
    await expect(feedback.locator(".feedback-word")).toHaveText("through");
    await page.setViewportSize({width: 1280, height: 900});
    await submitTake(page, "Record again");
    await expect(both).toBeEnabled();
    await expect(fox).toHaveAttribute("data-pose", "coaching");
    await expect(feedback.locator(".focus-word-accuracy")).toHaveText("Word score 60% → 88%");
    await duration(players.first()).toBeCloseTo(0.35, 2);
    await duration(players.nth(1)).toBeCloseTo(0.39, 2);
    await both.click();
    await button(page, "Record again").click();
    await page.getByRole("button", {name: /Cancel take/}).click();
    await expect(both).toBeEnabled();
    await expect(joined).toHaveJSProperty("paused", true);
    await duration(players.first()).toBeCloseTo(0.35, 2);
    expect(calls).toEqual(["recording", "tip", "recording", "tip", "recording"]);

    await page.getByRole("button", {name: /Back to lessons/}).click();
    await button(page, "Practise passage: A rainy day").click();
    await submitTake(page);
    await expect(both).toHaveCount(0);
    await expect(page.locator(".word-player")).toHaveCount(2);
    // Switching words and cancelling a retake remounted the controls, but only two
    // different assessments had a playable comparison.
    expect(activity.filter(event => event.action === "comparisonReady")).toHaveLength(2);
});

test("a one-point crossing stays neutral with reduced motion and a missing timing disables pairing", async ({page}) => {
    await page.setViewportSize({width: 320, height: 640});
    await page.emulateMedia({reducedMotion: "reduce"});
    const missing = hike(95, 100);
    missing[2].durationMs = null;
    const activity = [];
    await practice(page, {activity, lesson: "The mountain hike", takes: [hike(79, 90), hike(80, 100), missing]});
    await submitTake(page);
    await submitTake(page, "Record again");
    await expect(page.locator(".feedback-word")).toHaveText("through");
    await expect(page.locator(".improved-word")).toHaveCount(0);
    await expect(page.locator("#coach-feedback .coach-fox")).toHaveAttribute("data-pose", "coaching");
    await expect(button(page, "Play both")).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await button(page, "Play both").click();
    await expect(page.locator(".word-player").first().locator("use")).not.toHaveAttribute("style", /clip-path/);
    await button(page, "Stop both").click();
    await submitTake(page, "Record again");
    await expect(button(page, "Play both")).toHaveCount(0);
    await expect(page.locator(".improved-word")).toHaveCount(0);
    await expect(page.getByText(/Couldn’t isolate/)).toBeVisible();
    expect(activity.filter(event => event.action === "comparisonReady")).toHaveLength(1);
    await button(page, "Back to lessons").click();
    await expect(page.locator(".recap-progress")).toHaveText("You practised the ‘th’ sound in “through”.");
});

test("session recap shows both gains and opens the suggested word without spending a check", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const activity = [];
    const three = accuracy => [{...word, word: "three", accuracy, phonemes: [{phoneme: "θ", accuracy: 61}]}];
    const calls = await practice(page, {activity, lesson: "The mountain hike",
        takes: [hike(60, 100), hike(90, 100), three(63), three(94)]});
    await submitTake(page);
    await submitTake(page, "Record again");
    await button(page, "Back to lessons").click();
    await button(page, "Intermediate").click();
    await button(page, "Practise passage: Making an appointment").click();
    await submitTake(page);
    await submitTake(page, "Record again");
    await recordTake(page, "Record again");
    await button(page, "Back to lessons").click();

    const recap = page.getByRole("region", {name: "Session recap"});
    await expect(recap).toBeInViewport();
    await expect(recap).toContainText("2 passages · 5 takes");
    await expect(recap).toContainText("You scored higher on through and three.");
    await expect(button(page, "Intermediate")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", {name: /^Practise passage:/})).toHaveCount(2);
    await expect(button(page, "Try the ‘th’ in “Thursday”")).toBeVisible();
    await expect(recap.locator(".fox-jump")).toHaveCSS("animation-name", "none");
    await page.setViewportSize({width: 1280, height: 900});
    await expect(recap).toContainText("Keep practising the ‘th’ sound");
    await button(page, "Dismiss recap").click();
    await expect(recap).toHaveCount(0);
    await expect(button(page, "Show recap")).toBeFocused();
    await button(page, "Show recap").click();
    const next = button(page, "Try “Thursday” next");
    await expect(next).toBeFocused();
    await next.click();
    await expect(page.getByRole("heading", {name: "Making an appointment"})).toBeVisible();
    await expect(page.locator(".retake-target")).toHaveText("Thursday");
    await expect(page.locator(".listening-hint")).toHaveText("Listen for the “th” at the start of “Thursday”.");
    await expect(button(page, "Hear phrase")).toBeEnabled();
    await expect(page.locator(".listening-clip")).toHaveJSProperty("paused", true);
    await expect(page.locator("#coach-feedback")).toHaveCount(0);
    await button(page, "Listen to example").click();
    await expect.poll(() => page.locator(".example-controls audio").evaluate(a => a.currentTime)).toBeGreaterThan(0);
    await recordTake(page, "Start recording", "Focus on the “th” in “Thursday”");
    await expect.poll(() => activity.filter(event => event.action === "complete")).toHaveLength(3);
    await page.locator(".next-passage").click();
    await expect(page.getByRole("heading", {name: "The mountain hike"})).toBeVisible();
    await expect(page.locator(".retake-target, .listening-hint")).toHaveCount(0);
    await button(page, "Back to lessons").click();
    await expect(recap).toContainText("2 passages · 6 takes");
    expect(calls).toEqual(["recording", "tip", "recording", "recording", "tip", "recording"]);
});

test("guest recap counts only completed local takes, respects dismissal and clears on refresh", async ({page}) => {
    await page.setViewportSize({width: 320, height: 740});
    await page.emulateMedia({reducedMotion: "reduce"});
    const calls = await practice(page, {guest: true, lesson: "Ordering coffee"});
    const recap = page.getByRole("region", {name: "Session recap"});
    await button(page, "Start recording").click();
    await button(page, "Cancel take").click();
    await button(page, "Back to lessons").click();
    await expect(page.getByRole("heading", {name: "Choose your lesson"})).toBeVisible();
    await expect(recap).toHaveCount(0);
    await button(page, "Practise passage: Ordering coffee").click();
    await recordTake(page);
    await recordTake(page, "Record again");
    await recordTake(page, "Record again");
    await button(page, "Back to lessons").click();
    await expect(recap).toContainText("1 passage · 3 takes");
    await expect(page.locator(".recap-progress")).toHaveText("You read “Ordering coffee” three times.");
    await expect(recap).toHaveCSS("animation-name", "none");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await button(page, "Dismiss recap").click();
    await button(page, "Practise passage: A rainy day").click();
    await button(page, "Back to lessons").click();
    await expect(recap).toHaveCount(0);
    await button(page, "Show recap").click();
    await button(page, "Practise “Ordering coffee” again").click();
    await expect(page.getByRole("heading", {name: "Ordering coffee"})).toBeVisible();
    await expect(page.locator(".retake-target, .listening-hint, .recording-review")).toHaveCount(0);
    await recordTake(page);
    await page.locator(".next-passage").click();
    await recordTake(page);
    await button(page, "Back to lessons").click();
    await expect(recap).toContainText("2 passages · 5 takes");
    await page.reload();
    await expect(page.getByRole("heading", {name: "Choose your lesson"})).toBeVisible();
    await expect(recap).toHaveCount(0);
    await expect(button(page, "Show recap")).toHaveCount(0);
    expect(calls).toEqual([]);
});

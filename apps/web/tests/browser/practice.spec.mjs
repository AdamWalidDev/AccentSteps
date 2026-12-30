import { expect, test } from "@playwright/test";

test.use({hasTouch: true});

const beta = {email: "tester@example.invalid", isAdmin: false, isBetaTester: true};
const word = {word: "rainy", accuracy: 61, startMs: 30, durationMs: 260, phonemes: [{phoneme: "r", accuracy: 56}]};

async function practice(page, {guest = false, tipReady} = {}) {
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
    await page.route("**/recordings", route => {
        calls.push("recording");
        return route.fulfill({json: {message: "Checked", assessment: {words: [word]}}});
    });
    await page.route("**/feedback", async route => {
        calls.push("tip");
        await tipReady;
        return route.fulfill({json: {feedback: "Start slowly, then blend the sounds together."}});
    });
    await page.goto("/");
    if (guest) await page.getByRole("button", {name: "Browse lessons"}).click();
    await page.getByRole("button", {name: /Practise passage: A rainy day/}).click();
    return calls;
}

const button = (page, name) => page.getByRole("button", {name, exact: true});

async function submitTake(page) {
    await button(page, "Start recording").click();
    await expect(button(page, "Stop recording")).toBeVisible();
    // Give the fake microphone enough samples for the complete word clip.
    await page.waitForTimeout(750);
    await button(page, "Stop recording").click();
    await expect(page.getByRole("heading", {name: "Your recording"})).toBeVisible();
}

test("cancel releases the mic without a check and a cancelled retake restores the original review", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    const calls = await practice(page);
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
    await expect(page.locator("#coach-feedback")).toHaveCount(0);
    await cancel.click();
    await expect(button(page, "Record again")).toBeFocused();
    await expect(page.locator(".recorder-section audio")).toHaveAttribute("src", original);
    await expect(tip).toBeVisible();
    await expect(page.locator(".focus-word[aria-pressed=true]")).toHaveText("rainy");
    await expect(button(page, "Play your recording of “rainy”")).toBeEnabled();
    expect(await page.evaluate(() => window.lastTrack.readyState)).toBe("ended");
    expect(calls).toEqual(["recording", "tip"]);
});

test("slow examples share a pitch-preserving speed and never slow the learner's take", async ({page}) => {
    await page.setViewportSize({width: 1280, height: 900});
    const calls = await practice(page);
    const passage = page.locator(".example-controls audio");
    const toggle = page.locator(".example-controls .example-speed");
    await toggle.click();
    await button(page, "Listen to example").click();
    await expect(passage).toHaveJSProperty("paused", false);
    await expect(passage).toHaveJSProperty("playbackRate", 0.75);
    await expect(passage).toHaveJSProperty("preservesPitch", true);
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
    await expect.poll(() => players.last().evaluate(a => a.duration)).toBeCloseTo(0.58, 2);
    await expect(page.locator(".word-player:last-child use")).toHaveAttribute("style", /clip-path/);
    await expect(players.last()).toHaveJSProperty("ended", true);
    await button(page, "Play your recording of “rainy”").click();
    await expect(players.first()).toHaveJSProperty("ended", true);
    await wordToggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(passage).toHaveJSProperty("playbackRate", 1);
    await expect(players.last()).toHaveJSProperty("playbackRate", 1);
    expect(calls).toEqual(["recording", "tip"]);
});

test("guest can seek locally with touch or keyboard and cancel a retake with reduced motion", async ({page}) => {
    await page.setViewportSize({width: 320, height: 640});
    await page.emulateMedia({reducedMotion: "reduce"});
    const calls = await practice(page, {guest: true});
    await submitTake(page);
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

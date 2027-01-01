import { test, expect } from "@playwright/test"

const button = (page, name) => page.getByRole("button", { name, exact: true })
const word = { word: "rainy", accuracy: 61, startMs: 30, durationMs: 260, phonemes: [{ phoneme: "r", accuracy: 56 }] }

async function setup(page) {
    await page.context().grantPermissions(["microphone"])
    const calls = []
    page.on("request", request => {
        if (request.method() === "POST") calls.push(new URL(request.url()).pathname)
    })
    await page.route("**/auth/me", route => route.fulfill({ status: 401 }))
    await page.route("**/antiforgery-token", route => route.fulfill({ json: { token: "csrf" } }))
    return calls
}

async function record(page, start = "Start recording", heading = "Your recording") {
    await button(page, start).click()
    await expect(page.getByRole("timer")).toContainText("/ 0:20")
    await page.waitForTimeout(750)
    await button(page, "Stop recording").click()
    await expect(page.getByRole("heading", { name: heading })).toBeVisible()
}

test("a direct guest link works during cold start and sends only one explicit check", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    const calls = await setup(page)
    let status = "available"
    const ready = Promise.withResolvers()
    await page.route("**/guest/usage", async route => {
        await ready.promise
        await route.fulfill({ json: { status } })
    })
    await page.route("**/guest/check", route => {
        expect(route.request().headers().requestverificationtoken).toBe("csrf")
        status = "used"
        return route.fulfill({ json: { message: "Pronunciation score: 76/100.", assessment: { words: [word] } } })
    })
    await page.goto("/try")
    await expect(page.locator("h1")).toHaveText("A rainy day")
    await expect(page.getByText(/Checking availability/)).toBeVisible()
    await record(page)
    expect(calls).toEqual([])
    await expect(button(page, "Preparing check…")).toBeDisabled()
    ready.resolve()
    await expect(page.locator("#check-cost")).toContainText("Azure Speech")
    await record(page, "Record again")
    expect(calls).toEqual([])
    await button(page, "Check pronunciation").click()
    await expect(page.getByText("Take 2 · 61% accuracy")).toBeVisible()
    await expect(page.getByText(/Practise the “r”/)).toBeVisible()
    await expect(page.getByText(/Lift your tongue slightly/)).toBeVisible()
    await button(page, "Play your recording of “rainy”").click()
    await button(page, "Play the example of “rainy”").click()
    await expect(button(page, "Check pronunciation")).toHaveCount(0)
    await expect(page.locator("body")).toContainText("Free check used")
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    await record(page, "Record again", "New recording")
    await expect(button(page, "Check pronunciation")).toHaveCount(0)
    await page.reload()
    await expect(page.getByText(/You’ve used your free check/)).toBeVisible()
    await button(page, "Back to lessons").click()
    await expect(page.locator("h1")).toHaveText("Choose your lesson")
    expect(calls).toEqual(["/guest/check"])
})

test("leaving /try for sign-in clears the trial path and preserves campaign parameters", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const calls = await setup(page)
    await page.route("**/guest/usage", route => route.fulfill({ json: { status: "available" } }))
    await page.goto("/try/?utm_source=telegram")
    await expect(page.locator("h1")).toHaveText("A rainy day")
    await button(page, "Open menu").click()
    await button(page, "Sign in").click()
    await expect(page).toHaveURL("/?utm_source=telegram")
    await page.reload()
    await expect(button(page, "Try a free pronunciation check")).toBeVisible()
    expect(calls).toEqual([])
})

test("login offers the sample without registration and a spent daily budget keeps audio local", async ({ page }) => {
    const calls = await setup(page)
    await page.route("**/guest/usage", route => route.fulfill({ json: { status: "daily" } }))
    await page.goto("/")
    await button(page, "Try a free pronunciation check").click()
    await expect(page.getByText(/Today’s free checks are all taken/)).toBeVisible()
    await record(page)
    await expect(button(page, "Check pronunciation")).toHaveCount(0)
    await expect(button(page, "Play recording")).toBeVisible()
    await button(page, "Next passage").click()
    await expect(page.getByText(/Your audio stays in this browser/)).toBeVisible()
    expect(calls).toEqual([])
})

test("a lost response refreshes availability without resending guest audio", async ({ page }) => {
    const calls = await setup(page)
    let status = "available"
    await page.route("**/guest/usage", route => route.fulfill({ json: { status } }))
    await page.route("**/guest/check", route => {
        status = "used"
        return route.abort()
    })
    await page.goto("/?try=1")
    await record(page)
    await button(page, "Check pronunciation").click()
    await expect(page.getByText(/couldn’t confirm your check/)).toBeVisible()
    await expect(button(page, "Retry check")).toHaveCount(0)
    await expect(button(page, "Check pronunciation")).toHaveCount(0)
    expect(calls).toEqual(["/guest/check"])
})

test("the free check is prepared before recording and no audio is submitted on Stop", async ({ page }) => {
    const calls = await setup(page)
    let tokens = 0
    await page.route("**/guest/usage", route => route.fulfill({ json: {status: "available"} }))
    await page.route("**/antiforgery-token", route => {
        tokens++
        return route.fulfill({ json: {token: "ready"} })
    })
    await page.goto("/?try=1")
    await expect.poll(() => tokens).toBe(1)
    await record(page)
    await record(page, "Record again")
    await expect(button(page, "Check pronunciation")).toHaveCSS("touch-action", "manipulation")
    expect(tokens).toBe(1)
    expect(calls).toEqual([])
})

test("an expired session can be refreshed without another recording or automatic submission", async ({page}) => {
    const calls = await setup(page)
    let tokens = 0
    await page.route("**/guest/usage", route => route.fulfill({ json: {status: "available"} }))
    await page.route("**/antiforgery-token", route => route.fulfill({ json: {token: String(++tokens)} }))
    await page.route("**/guest/check", route => route.fulfill({status: 400}))
    await page.goto("/?try=1")
    await record(page)
    const check = button(page, "Check pronunciation")
    await expect(check).toBeEnabled()
    expect(calls).toEqual([])
    await check.click()
    await button(page, "Check availability").click()
    await expect(check).toBeEnabled()
    await expect.poll(() => tokens).toBe(2)
    expect(calls).toEqual(["/guest/check"])
})

test.describe("guest touch controls", () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } })

    // Hold permission and the final stop event independently of the real recorder.
    async function delayCapture(page) {
        await page.evaluate(() => {
            const mic = Promise.withResolvers()
            const finished = Promise.withResolvers()
            window.allowMic = mic.resolve
            window.finishTake = finished.resolve
            const getStream = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
            navigator.mediaDevices.getUserMedia = constraints => mic.promise.then(() => getStream(constraints))
            window.MediaRecorder = class extends MediaRecorder {
                constructor(stream) {
                    super(stream)
                    this.addEventListener("stop", event => {
                        event.stopImmediatePropagation()
                        finished.promise.then(failed => {
                            if (failed) this.dispatchEvent(new Event("error"))
                            this.dispatchEvent(new Event("stop"))
                        })
                    }, { once: true })
                }
            }
        })
    }

    for (const status of ["available", "daily"]) {
        test(`Start and Stop switch layouts before audio is ready (${status})`, async ({ page }) => {
            const calls = await setup(page)
            await page.route("**/guest/usage", route => route.fulfill({ json: { status } }))
            await page.goto("/try")
            await expect(page.getByText(status === "available" ? /One free pronunciation/ : /all taken/)).toBeVisible()
            await delayCapture(page)

            const start = button(page, "Start recording")
            await start.scrollIntoViewIfNeeded()
            const before = await start.boundingBox()
            await start.tap()
            const starting = button(page, "Starting microphone")
            await expect(starting).toBeDisabled()
            await expect(starting.locator(".live-waveform")).toBeVisible()
            await expect(starting.locator(".pill-recording")).toHaveCSS("opacity", "1")
            await expect(page.getByRole("timer")).toHaveCount(0)
            await expect(button(page, "Stop recording")).toHaveCount(0)
            expect(await starting.boundingBox()).toEqual(before)
            await page.evaluate(() => window.allowMic())
            await expect(page.getByRole("timer")).toBeVisible()
            await page.waitForTimeout(750)
            await button(page, "Stop recording").tap()

            const play = button(page, "Play recording")
            const check = button(page, "Check pronunciation")
            await expect(page.getByRole("timer")).toHaveCount(0)
            await expect(play).toBeVisible()
            await expect(page.getByRole("slider", { name: "Seek in your recording" })).toBeDisabled()
            await expect(button(page, "Record again")).toBeDisabled()
            await expect(button(page, "Next passage")).toBeDisabled()
            // Even after the double-tap guard expires, there is no usable take yet.
            await page.waitForTimeout(400)
            await expect(play).toBeDisabled()
            if (status === "available") {
                await expect(check).toBeDisabled()
                expect(await check.boundingBox()).toEqual(before)
            } else {
                await expect(check).toHaveCount(0)
            }
            const playerPosition = await play.boundingBox()
            await page.evaluate(() => window.finishTake())
            await expect(play).toBeEnabled()
            expect(await play.boundingBox()).toEqual(playerPosition)
            await expect(button(page, "Record again")).toBeEnabled()
            if (status === "available") await expect(check).toBeEnabled()
            else await expect(check).toHaveCount(0)
            await play.tap()
            await expect(button(page, "Pause recording")).toBeVisible()
            expect(calls).toEqual([])
        })
    }

    for (const [width, height] of [[360, 740], [844, 390]]) {
        test(`the playback wave stays above the button from the first frame at ${width}px`, async ({ page }) => {
            await page.setViewportSize({ width, height })
            const calls = await setup(page)
            await page.route("**/guest/usage", route => route.fulfill({ json: { status: "available" } }))
            await page.goto("/try")
            await button(page, "Start recording").tap()
            const stop = button(page, "Stop recording")
            await expect(stop).toBeEnabled()
            await page.waitForTimeout(750)

            // A locator assertion after tap can miss a wave crossing the button before paint.
            await page.evaluate(() => {
                const control = document.querySelector(".recorder-control")
                const observer = new MutationObserver(() => {
                    if (control.dataset.state !== "preview") return
                    observer.disconnect()
                    const wave = control.querySelector(".recording-waveform svg")
                    const pill = control.querySelector(".record-pill")
                    window.firstWaveGap = pill.getBoundingClientRect().top - wave.getBoundingClientRect().bottom
                })
                observer.observe(control, { attributes: true, attributeFilter: ["data-state"] })
            })
            await stop.tap()
            await expect(button(page, "Play recording")).toBeEnabled()
            expect(await page.evaluate(() => window.firstWaveGap)).toBeGreaterThan(0)
            expect(calls).toEqual([])
        })
    }

    test("a failed retake restores the original audio only after finalization", async ({ page }) => {
        const calls = await setup(page)
        await page.route("**/guest/usage", route => route.fulfill({ json: { status: "available" } }))
        await page.goto("/try")
        await record(page)
        const player = page.locator(".recorder-section audio")
        const play = button(page, "Play recording")
        await expect(play).toBeEnabled()
        const original = await player.getAttribute("src")
        await delayCapture(page)
        await button(page, "Record again").tap()
        await expect(play).toBeDisabled()
        await page.evaluate(() => window.allowMic())
        await button(page, "Stop recording").tap()
        await expect(play).toBeDisabled()
        await expect(player).not.toHaveAttribute("src")
        await page.evaluate(() => window.finishTake(true))
        await expect(page.getByText(/couldn’t capture your recording/)).toBeVisible()
        await expect(player).toHaveAttribute("src", original)
        await expect(play).toBeEnabled()
        expect(calls).toEqual([])
    })

    async function checkPressFeedback(page, session, control) {
        await expect(control).toBeEnabled()
        await control.scrollIntoViewIfNeeded()
        const bounds = await control.boundingBox()
        const point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
        const appearance = () => control.evaluate(el => {
            const style = getComputedStyle(el)
            return [style.backgroundColor, style.filter]
        })
        const idle = await appearance()
        await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] })
        expect(await appearance()).not.toEqual(idle)
        expect(await control.boundingBox()).toEqual(bounds)
        await session.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] })
        expect(await appearance()).toEqual(idle)
        await expect(control).toBeEnabled()
    }

    for (const [width, height] of [[360, 600], [844, 390]]) {
        test(`Record again and Cancel respond on contact without retake motion at ${width}px`, async ({ page }) => {
            await page.setViewportSize({ width, height })
            const calls = await setup(page)
            await page.route("**/guest/usage", route => route.fulfill({ json: { status: "available" } }))
            await page.route("**/guest/check", route => route.fulfill({ json: { assessment: { words: [word] } } }))
            await page.goto("/try")
            await record(page)
            const session = await page.context().newCDPSession(page)
            const again = button(page, "Record again")
            const cancel = page.getByRole("button", { name: /Cancel take/ })
            const player = page.locator(".recorder-section audio")
            await expect(button(page, "Play recording")).toBeEnabled()
            const original = await player.getAttribute("src")
            for (const reviewed of [false, true]) {
                if (reviewed) {
                    await button(page, "Check pronunciation").tap()
                    await expect(page.locator("#coach-feedback")).toBeVisible()
                    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }))
                }
                await checkPressFeedback(page, session, again)
                await expect(player).toHaveAttribute("src", original)
                const inPlace = reviewed && width < 800
                const scroll = await page.evaluate(() => window.scrollY)
                const before = await again.boundingBox()
                // Other retakes still return to the large recording pill.
                if (!inPlace) await page.evaluate(() => {
                    const section = document.querySelector(".recorder-section")
                    const observer = new MutationObserver(() => {
                        if (!section.querySelector(".cancel-take")) return
                        observer.disconnect()
                        window.retakeFrame = {
                            transform: section.querySelector(".record-pill").style.transform,
                            fades: [...section.querySelectorAll(".recorder-coach, .pill-stop, .cancel-take")]
                                .map(el => getComputedStyle(el).animationName),
                            feedback: !!document.querySelector("#coach-feedback"),
                        }
                    })
                    observer.observe(section, { subtree: true, childList: true })
                })
                await again.tap()
                await expect(cancel).toBeInViewport()
                if (inPlace) {
                    expect(await button(page, "Stop recording").boundingBox()).toEqual(before)
                    await expect(page.locator(".practice-text")).toBeInViewport()
                } else {
                    expect(await page.evaluate(() => window.retakeFrame)).toEqual({
                        transform: "", fades: ["none", "none", "none"], feedback: false,
                    })
                }
                await checkPressFeedback(page, session, cancel)
                await expect(page.getByRole("timer")).toBeVisible()
                await cancel.tap()
                await expect(again).toBeFocused()
                await expect(player).toHaveAttribute("src", original)
                await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(scroll)
                expect(calls).toEqual(reviewed ? ["/guest/check"] : [])
            }
        })
    }

    test("a scored retake keeps the passage, feedback and actions in place through Cancel and Stop", async ({ page }) => {
        const calls = await setup(page)
        await page.route("**/guest/usage", route => route.fulfill({ json: { status: "available" } }))
        await page.route("**/guest/check", route => route.fulfill({
            json: { message: "Pronunciation score: 76/100.", assessment: { words: [word] } },
        }))
        await page.goto("/try")
        await record(page)
        await button(page, "Check pronunciation").tap()
        const feedback = page.locator("#coach-feedback")
        const clip = feedback.locator(".play-word").first()
        const again = button(page, "Record again")
        const play = button(page, "Play recording")
        const player = page.locator(".recorder-section audio")
        await expect(clip).toBeEnabled()
        const original = await player.getAttribute("src")
        await delayCapture(page)

        // A final position alone misses a one-frame jump followed by scroll restoration.
        await page.evaluate(async () => {
            window.scrollTo({ top: 60, behavior: "instant" })
            await new Promise(requestAnimationFrame)
            const layout = () => [window.scrollY, ...Array.from(document.querySelectorAll(
                ".practice-text, .recorder-section, #coach-feedback, .recorder-actions button",
            ), el => {
                const { x, y, width, height } = el.getBoundingClientRect()
                return [x, y, width, height].map(Math.round)
            })]
            const before = layout()
            function watch() {
                const current = layout()
                if (JSON.stringify(current) !== JSON.stringify(before)) window.retakeJump = { before, current }
                else requestAnimationFrame(watch)
            }
            requestAnimationFrame(watch)
        })
        const primary = await again.boundingBox()
        const secondary = await button(page, "Next passage").boundingBox()
        await again.tap()
        await expect(play).toBeDisabled()
        await expect(player).toHaveAttribute("src", original)
        await expect(page.getByRole("timer")).toHaveCount(0)
        await page.evaluate(() => window.allowMic())
        const cancel = page.getByRole("button", { name: /Cancel take/ })
        const stop = button(page, "Stop recording")
        await expect(page.getByRole("timer")).toBeVisible()
        await expect(page.locator(".live-waveform")).toBeVisible()
        expect(await stop.boundingBox()).toEqual(primary)
        expect(await cancel.boundingBox()).toEqual(secondary)
        await expect(clip).toBeDisabled()
        await expect(feedback).toContainText(/(first|previous) take/i)
        await cancel.tap()
        await expect(again).toBeFocused()
        // A second tap in the same slot must not discard the restored review via Next passage.
        await page.touchscreen.tap(secondary.x + secondary.width / 2, secondary.y + secondary.height / 2)
        await expect(player).toHaveAttribute("src", original)
        await expect(clip).toBeEnabled()
        await expect(page.locator(".recorder-section")).toContainText("76/100")

        await again.tap()
        await expect(stop).toBeEnabled()
        await page.waitForTimeout(750)
        await stop.tap()
        await expect(play).toBeDisabled()
        await expect(player).not.toHaveAttribute("src")
        await page.evaluate(() => window.finishTake())
        await page.touchscreen.tap(primary.x + primary.width / 2, primary.y + primary.height / 2)
        await expect(play).toBeEnabled()
        await expect(again).toBeEnabled()
        await expect(player).not.toHaveAttribute("src", original)
        await expect(page.locator(".recorder-section")).not.toContainText("76/100")
        await expect(feedback).toContainText(/(first|previous) take/i)
        await expect(feedback).toContainText("61%")
        await expect(button(page, "Check pronunciation")).toHaveCount(0)
        expect(await page.evaluate(() => window.retakeJump)).toBeUndefined()
        expect(calls).toEqual(["/guest/check"])
    })

    test("holding Cancel take pauses only the waveform on first takes and retakes", async ({ page }) => {
        const calls = await setup(page)
        await page.route("**/guest/usage", route => route.fulfill({ json: { status: "available" } }))
        await page.goto("/try")
        const session = await page.context().newCDPSession(page)
        const cancel = page.getByRole("button", { name: /Cancel take/ })
        await page.evaluate(() => {
            const read = AnalyserNode.prototype.getFloatTimeDomainData
            AnalyserNode.prototype.getFloatTimeDomainData = function (samples) {
                window.waveformReads++
                return read.call(this, samples)
            }
            window.MediaRecorder = class extends MediaRecorder {
                constructor(stream) {
                    super(stream)
                    window.waveformReads = 0
                    window.activeRecorder = this
                }
            }
        })
        const reads = () => page.evaluate(() => window.waveformReads)
        for (const action of ["Start recording", "Record again"]) {
            if (action === "Record again") await record(page)
            await button(page, action).tap()
            await cancel.scrollIntoViewIfNeeded()
            await expect.poll(reads).toBeGreaterThan(0)
            const recorder = await page.evaluateHandle(() => window.activeRecorder)
            const bounds = await cancel.boundingBox()
            const point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
            await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] })
            const held = await reads()
            await page.evaluate(async () => {
                for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
            })
            expect(await reads()).toBe(held)
            expect(await recorder.evaluate(r => r.state)).toBe("recording")
            await session.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] })
            await expect.poll(reads).toBeGreaterThan(held)
            expect(await recorder.evaluate(r => r.state)).toBe("recording")
            await cancel.tap()
            await expect(button(page, action)).toBeEnabled()
            expect(await recorder.evaluate(r => r.stream.getAudioTracks()[0].readyState)).toBe("ended")
            await recorder.dispose()
        }
        expect(calls).toEqual([])
    })

    test("Start and Stop show touch feedback before release and ignore cancelled touches", async ({ page }) => {
        const calls = await setup(page)
        await page.route("**/guest/usage", route => route.fulfill({ json: { status: "available" } }))
        await page.route("**/guest/check", route => route.abort())
        await page.goto("/?try=1")
        const session = await page.context().newCDPSession(page)
        const start = button(page, "Start recording")
        await start.scrollIntoViewIfNeeded()
        const bounds = await start.boundingBox()
        const point = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }
        const touch = type => session.send("Input.dispatchTouchEvent", {
            type, touchPoints: type === "touchStart" ? [point] : [],
        })
        for (const control of [start, button(page, "Stop recording")]) {
            await expect(control).toBeEnabled()
            const fill = () => control.evaluate(el => getComputedStyle(el, "::before").filter)
            await expect.poll(fill).toBe("none")
            await touch("touchStart")
            expect(await fill()).toMatch(/brightness/)
            expect(await control.boundingBox()).toEqual(bounds)
            await touch("touchCancel")
            await expect.poll(fill).toBe("none")
            await expect(control).toBeEnabled()
            await control.tap()
            await page.waitForTimeout(750)
        }
        await expect(button(page, "Check pronunciation")).toBeEnabled()
        expect(calls).toEqual([])
    })

    test("a second Stop tap stays local and a fresh press checks once in place", async ({ page }) => {
        const calls = await setup(page)
        const result = Promise.withResolvers()
        await page.route("**/guest/usage", route => route.fulfill({ json: { status: "available" } }))
        await page.route("**/guest/check", async route => {
            await result.promise
            await route.fulfill({ json: { message: "Checked", assessment: { words: [word] } } })
        })
        await page.goto("/?try=1")
        const start = button(page, "Start recording")
        await start.scrollIntoViewIfNeeded()
        const before = await start.boundingBox()
        await start.tap()
        const stop = button(page, "Stop recording")
        await expect(stop).toBeVisible()
        await page.waitForTimeout(750)
        expect(await stop.boundingBox()).toEqual(before)
        const tap = () => page.touchscreen.tap(before.x + before.width / 2, before.y + before.height / 2)
        await tap()
        const check = button(page, "Check pronunciation")
        await expect(check).toBeDisabled()
        await tap()
        await expect(check).toBeEnabled()
        expect(await check.boundingBox()).toEqual(before)
        // A release from a press that began before Check was enabled is still unsafe.
        await check.dispatchEvent("click", { detail: 1 })
        await expect(check).toBeEnabled()
        expect(calls).toEqual([])

        // Chrome may still group a fresh press with Stop in the click count.
        await check.dispatchEvent("pointerdown", { pointerType: "touch" })
        await check.dispatchEvent("click", { detail: 2 })
        await expect(button(page, "Analyzing recording")).toBeDisabled()
        expect(await page.locator(".record-pill").boundingBox()).toEqual(before)
        await tap()
        await expect.poll(() => calls).toEqual(["/guest/check"])
        result.resolve()
        await expect(page.getByText("First take · 61% accuracy")).toBeVisible()
        expect(calls).toEqual(["/guest/check"])
    })
})

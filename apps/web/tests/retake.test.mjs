import assert from "node:assert/strict"
import { test } from "node:test"
import { animateRetake } from "../src/features/practice/retake.ts"

function setup(t, instant = false) {
    const saved = new Map(["window", "requestAnimationFrame", "cancelAnimationFrame"]
        .map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]))
    t.after(() => {
        for (const [name, descriptor] of saved) {
            if (descriptor) Object.defineProperty(globalThis, name, descriptor)
            else delete globalThis[name]
        }
    })
    let next
    globalThis.requestAnimationFrame = callback => { next = callback; return 1 }
    globalThis.cancelAnimationFrame = () => { next = undefined }
    globalThis.window = {
        innerHeight: 720, scrollY: 0,
        scrollTo({ top }) { this.scrollY = top },
    }
    t.mock.method(performance, "now", () => 0)
    const page = { style: { minHeight: "100svh" } }
    const pill = {
        closest: () => page, style: {},
        getBoundingClientRect: () => ({ left: 20, top: 500, bottom: 560, width: 320, height: 60 }),
    }
    const origin = { button: instant ? undefined : { left: 16, top: 660, width: 160, height: 48 }, scrollY: 300 }
    const cancel = animateRetake(pill, origin)
    return { pill, page, cancel, advance: time => next?.(time) }
}

test("a retake starts at the old button even after the browser clamps the scroll position", t => {
    const { pill, page, advance } = setup(t)
    assert.equal(window.scrollY, 300)
    assert.equal(pill.style.transform, "translate(-84px, 454px)")
    assert.equal(pill.style.width, "160px")
    assert.equal(pill.style.height, "48px")
    advance(150)
    assert.equal(window.scrollY, 150)
    assert.equal(pill.style.transform, "translate(-42px, 227px)")
    assert.equal(pill.style.width, "240px")
    assert.equal(pill.style.height, "54px")
    advance(300)
    assert.equal(pill.style.width, "")
    assert.equal(pill.style.height, "")
    assert.equal(window.scrollY, 0)
    assert.equal(page.style.minHeight, "100svh")
    assert.equal(pill.style.transform, "")
    assert.equal(pill.style.borderRadius, "")
})

test("leaving mid-retake releases the page height and cancels pending scrolls", t => {
    const { pill, page, advance, cancel } = setup(t)
    cancel()
    window.scrollY = 32
    advance(240)
    assert.equal(window.scrollY, 32)
    assert.equal(pill.style.transform, "")
    assert.equal(page.style.minHeight, "100svh")
})

test("an instant retake goes straight to the live layout without resizing the button", t => {
    const { pill, page, advance } = setup(t, true)
    assert.equal(window.scrollY, 0)
    assert.equal(page.style.minHeight, "100svh")
    assert.deepEqual(pill.style, {})
    assert.equal(advance(240), undefined)
})

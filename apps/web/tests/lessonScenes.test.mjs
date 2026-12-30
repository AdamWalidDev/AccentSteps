import assert from "node:assert/strict"
import { test } from "node:test"
import { passages } from "../src/features/practice/passage.ts"
import { sceneFor } from "../src/features/practice/lessonScenes.ts"
import { animateScene } from "../src/features/practice/sceneMotion.ts"

test("each illustration has a distinct scene and unknown artwork stays still", () => {
    const scenes = passages.map(({ image }) => sceneFor(image))
    assert.ok(scenes.every(scene => typeof scene === "function"))
    assert.equal(new Set(scenes).size, passages.length)
    assert.equal(sceneFor("another_painting.jpg"), undefined)
})

test("a missing canvas context leaves the static illustration alone", () => {
    assert.equal(animateScene({ getContext: () => null }, assert.fail), undefined)
})

test("motion runs only on screen, respects preference changes, and stops when the lesson closes", t => {
    const motion = Object.assign(new EventTarget(), { matches: true })
    const page = Object.assign(new EventTarget(), { hidden: false })
    const frames = new Map()
    let id = 0
    let intersect, resize
    const globals = {
        window: { devicePixelRatio: 3, matchMedia: () => motion },
        document: page,
        requestAnimationFrame: callback => { frames.set(++id, callback); return id },
        cancelAnimationFrame: key => frames.delete(key),
        ResizeObserver: class {
            constructor(callback) { resize = callback }
            observe() {}
            disconnect() { resize = null }
        },
        IntersectionObserver: class {
            constructor(callback) { intersect = visible => callback([{ isIntersecting: visible }]) }
            observe() {}
            disconnect() { intersect = null }
        },
    }
    for (const [name, value] of Object.entries(globals)) {
        const original = Object.getOwnPropertyDescriptor(globalThis, name)
        globalThis[name] = value
        t.after(() => {
            if (original) Object.defineProperty(globalThis, name, original)
            else delete globalThis[name]
        })
    }

    const context = { clearRect: t.mock.fn(), setTransform: t.mock.fn() }
    const canvas = { isConnected: true, clientWidth: 450, getContext: () => context }
    const draw = t.mock.fn()
    const stop = animateScene(canvas, draw)
    intersect(true)
    assert.equal(frames.size, 0)
    motion.matches = false
    motion.dispatchEvent(new Event("change"))
    assert.deepEqual([canvas.width, canvas.height], [900, 300])
    canvas.clientWidth = 600
    resize()
    assert.equal(frames.size, 1)
    assert.deepEqual([canvas.width, canvas.height], [1200, 400])

    for (const time of [0, 8, 16, 34]) {
        const callback = frames.get(id)
        frames.delete(id)
        callback(time)
    }
    assert.equal(draw.mock.callCount(), 2)
    intersect(false)
    assert.equal(frames.size, 0)
    intersect(true)
    assert.equal(frames.size, 1)
    page.hidden = true
    page.dispatchEvent(new Event("visibilitychange"))
    assert.equal(frames.size, 0)
    page.hidden = false
    page.dispatchEvent(new Event("visibilitychange"))
    assert.equal(frames.size, 1)
    motion.matches = true
    motion.dispatchEvent(new Event("change"))
    assert.equal(frames.size, 0)
    motion.matches = false
    motion.dispatchEvent(new Event("change"))
    stop()
    page.dispatchEvent(new Event("visibilitychange"))
    motion.dispatchEvent(new Event("change"))
    assert.equal(frames.size, 0)
    assert.equal(intersect, null)
    assert.equal(resize, null)
})

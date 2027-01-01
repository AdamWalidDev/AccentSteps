import assert from "node:assert/strict"
import { mock, test } from "node:test"
import { startMicrophoneWaveform } from "../src/features/practice/microphoneWaveform.ts"

const flushPromises = () => new Promise(resolve => setImmediate(resolve))

function audioEnvironment(t, options = {}) {
    const saved = new Map(
        ["AudioContext", "requestAnimationFrame", "cancelAnimationFrame"]
            .map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
    )
    const frames = new Map()
    const contexts = []
    const cleanup = []
    const track = { stop: mock.fn() }
    const stream = { getTracks: () => [track] }
    let amplitude = 0
    let nextFrame = 0
    let time = 0

    class FakeAudioContext {
        state = "suspended"
        analyser = {
            fftSize: 0,
            getFloatTimeDomainData: mock.fn(samples => {
                for (let i = 0; i < samples.length; i++) {
                    const level = typeof amplitude === "function" ? amplitude(i, samples.length) : amplitude
                    samples[i] = level * (i % 2 === 0 ? 1 : -1)
                }
            }),
            connect: mock.fn(),
            disconnect: mock.fn(),
        }
        source = { connect: mock.fn(), disconnect: mock.fn() }
        createAnalyser = () => this.analyser
        createMediaStreamSource = mock.fn(receivedStream => {
            assert.equal(receivedStream, stream)
            if (options.setupError) throw new Error("Audio source unavailable")
            return this.source
        })
        resume = mock.fn(async () => {
            if (options.resume) await options.resume()
            if (this.state !== "closed") this.state = "running"
        })
        close = mock.fn(async () => { this.state = "closed" })

        constructor() { contexts.push(this) }
    }

    globalThis.AudioContext = FakeAudioContext
    globalThis.requestAnimationFrame = callback => {
        frames.set(++nextFrame, callback)
        return nextFrame
    }
    globalThis.cancelAnimationFrame = id => frames.delete(id)
    t.mock.method(console, "warn", () => {})
    t.after(() => {
        cleanup.forEach(stop => stop())
        for (const [name, descriptor] of saved) {
            if (descriptor) Object.defineProperty(globalThis, name, descriptor)
            else delete globalThis[name]
        }
    })

    return {
        stream, track, contexts, frames,
        onCleanup(stop) { cleanup.push(stop) },
        setAmplitude(value) { amplitude = value },
        advance(count = 1) {
            for (let frame = 0; frame < count; frame++) {
                time += 16
                const callbacks = [...frames.values()]
                frames.clear()
                callbacks.forEach(callback => callback(time))
            }
        },
    }
}

test("bars grow with microphone volume and settle smoothly during silence", async t => {
    const audio = audioEnvironment(t)
    let heights = []
    const stop = startMicrophoneWaveform(audio.stream, values => { heights = [...values] })
    audio.onCleanup(stop)
    await flushPromises()

    audio.advance(120)
    assert.ok(heights.every(height => Math.abs(height - 5) < 0.01))

    audio.setAmplitude(0.02)
    audio.advance()
    const firstSpeechFrame = heights[7]
    audio.advance(60)
    const quietSpeech = heights[7]
    assert.ok(firstSpeechFrame > 5 && firstSpeechFrame < quietSpeech)

    audio.setAmplitude(0.1)
    audio.advance(60)
    const loudSpeech = heights[7]
    assert.ok(loudSpeech > quietSpeech + 10)

    audio.setAmplitude(0)
    audio.advance()
    assert.ok(heights[7] > 5 && heights[7] < loudSpeech)
    audio.advance(120)
    assert.ok(heights.every(height => Math.abs(height - 5) < 0.01))
})

test("the fox shares the waveform analyser and settles when speech stops", async t => {
    const audio = audioEnvironment(t)
    let level
    const stop = startMicrophoneWaveform(audio.stream, (_, value) => { level = value })
    audio.onCleanup(stop)
    await flushPromises()
    audio.advance()
    assert.equal(level, 0)
    audio.setAmplitude(0.03)
    audio.advance(30)
    const quiet = level
    assert.ok(quiet > 0 && quiet < 1)
    audio.setAmplitude(1)
    audio.advance(40)
    const loud = level
    assert.ok(loud > quiet && loud <= 1)
    audio.setAmplitude(0)
    audio.advance()
    assert.ok(level > 0 && level < loud)
    audio.advance(100)
    assert.ok(level < 0.01)
    assert.equal(audio.contexts.length, 1)
    assert.equal(audio.contexts[0].createMediaStreamSource.mock.callCount(), 1)
    stop()
    assert.equal(audio.frames.size, 0)
})

test("bars reflect different parts of the audio signal and stay inside the SVG", async t => {
    const audio = audioEnvironment(t)
    let heights = []
    const stop = startMicrophoneWaveform(audio.stream, values => { heights = [...values] })
    audio.onCleanup(stop)
    await flushPromises()

    audio.setAmplitude((index, length) => index < length / 2 ? 0.001 : 2)
    audio.advance(120)
    assert.ok(heights[8] < heights[26] - 45)
    assert.ok(heights.every(height => Number.isFinite(height) && height >= 5 && height <= 64))
})

test("the 35-bar recording pill tapers at both ends and responds on both sides", async t => {
    const audio = audioEnvironment(t)
    let heights = []
    audio.onCleanup(startMicrophoneWaveform(audio.stream, values => { heights = [...values] }))
    await flushPromises()

    audio.setAmplitude(0.25)
    audio.advance(60)
    assert.equal(heights.length, 35)
    assert.ok(heights[0] < 6 && heights.at(-1) < 6)
    assert.ok(heights[8] > heights[17] + 20)
    assert.ok(heights[26] > heights[17] + 20)
})

test("pausing skips microphone analysis and drawing until the same meter resumes", async t => {
    const audio = audioEnvironment(t)
    const onFrame = mock.fn()
    let paused = false
    const stop = startMicrophoneWaveform(audio.stream, onFrame, () => paused)
    audio.onCleanup(stop)
    await flushPromises()
    const reads = audio.contexts[0].analyser.getFloatTimeDomainData.mock
    audio.advance()
    paused = true
    audio.advance(10)
    assert.equal(reads.callCount(), 1)
    assert.equal(onFrame.mock.callCount(), 1)

    paused = false
    audio.advance()
    assert.equal(reads.callCount(), 2)
    assert.equal(onFrame.mock.callCount(), 2)
    assert.equal(audio.contexts.length, 1)
    assert.equal(audio.frames.size, 1)

    paused = true
    audio.advance()
    stop()
    assert.equal(audio.frames.size, 0)
    assert.equal(audio.track.stop.mock.callCount(), 0)
})

test("cleanup releases analysis without stopping the recorder's microphone stream", async t => {
    const audio = audioEnvironment(t)
    const onFrame = mock.fn()
    const stop = startMicrophoneWaveform(audio.stream, onFrame)
    await flushPromises()
    audio.advance()
    const context = audio.contexts[0]
    assert.equal(context.source.connect.mock.calls[0].arguments[0], context.analyser)
    assert.equal(context.analyser.connect.mock.callCount(), 0)

    stop()
    stop()
    audio.advance(5)
    assert.equal(audio.frames.size, 0)
    assert.equal(onFrame.mock.callCount(), 1)
    assert.equal(context.source.disconnect.mock.callCount(), 1)
    assert.equal(context.analyser.disconnect.mock.callCount(), 1)
    assert.equal(context.close.mock.callCount(), 1)
    assert.equal(audio.track.stop.mock.callCount(), 0)
})

test("stopping while audio resumes cannot restart the animation", async t => {
    let resume
    const audio = audioEnvironment(t, { resume: () => new Promise(resolve => { resume = resolve }) })
    const onFrame = mock.fn()
    const stop = startMicrophoneWaveform(audio.stream, onFrame)
    stop()
    resume()
    await flushPromises()
    assert.equal(audio.frames.size, 0)
    assert.equal(onFrame.mock.callCount(), 0)
    assert.equal(audio.contexts[0].close.mock.callCount(), 1)
})

test("audio setup failure releases the context without affecting recording", t => {
    const audio = audioEnvironment(t, { setupError: true })
    const stop = startMicrophoneWaveform(audio.stream, mock.fn())
    stop()
    assert.equal(audio.contexts[0].close.mock.callCount(), 1)
    assert.equal(audio.frames.size, 0)
    assert.equal(audio.track.stop.mock.callCount(), 0)
})

test("a failed audio resume releases the source and never schedules animation", async t => {
    const audio = audioEnvironment(t, { resume: () => Promise.reject(new Error("Resume failed")) })
    const stop = startMicrophoneWaveform(audio.stream, mock.fn())
    await flushPromises()
    stop()
    assert.equal(audio.contexts[0].source.disconnect.mock.callCount(), 1)
    assert.equal(audio.contexts[0].close.mock.callCount(), 1)
    assert.equal(audio.frames.size, 0)
})

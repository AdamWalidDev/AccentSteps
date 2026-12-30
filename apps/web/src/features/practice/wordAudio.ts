export type WordTiming = {
    startMs?: number | null
    durationMs?: number | null
}

// Slice decoded audio at sample boundaries. Seeking a MediaRecorder blob can be imprecise.
export function wordSamples(samples: Float32Array, sampleRate: number, timing: WordTiming) {
    const { startMs, durationMs } = timing
    if (startMs == null || durationMs == null || !Number.isFinite(startMs) ||
        !Number.isFinite(durationMs) || startMs < 0 || durationMs <= 0) return null

    const start = Math.round(startMs * sampleRate / 1000)
    const end = Math.round((startMs + durationMs) * sampleRate / 1000)
    // The browser and the server can disagree slightly on the last frame.
    if (start >= samples.length || end <= start || end > samples.length + sampleRate * 0.05) return null

    const clip = samples.slice(start, end)
    // Fade the cut edges over 4 ms to prevent clicks without adding adjacent words.
    const fade = Math.min(Math.round(0.004 * sampleRate), Math.floor(clip.length / 2))
    for (let i = 0; i < fade; i++) {
        clip[i] *= i / fade
        clip[clip.length - 1 - i] *= i / fade
    }
    return clip
}

export async function decodeAudio(context: AudioContext, source: string | Blob, signal: AbortSignal) {
    let audio: Blob
    if (typeof source === "string") {
        const response = await fetch(source, { signal })
        if (!response.ok) throw new Error("Example audio unavailable")
        audio = await response.blob()
    } else {
        audio = source
    }

    const data = await audio.arrayBuffer()
    signal.throwIfAborted()
    const decoded = await context.decodeAudioData(data)
    signal.throwIfAborted()
    return decoded
}

// Native audio playback can slow a clip without lowering its pitch. Give it only
// the isolated samples, so a short word never plays into the following one.
export function wordWav(samples: Float32Array, sampleRate: number) {
    const dataSize = samples.length * 2
    const bytes = new ArrayBuffer(44 + dataSize)
    const view = new DataView(bytes)
    const tag = (offset: number, text: string) => {
        for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
    }
    tag(0, "RIFF")
    view.setUint32(4, 36 + dataSize, true)
    tag(8, "WAVEfmt ")
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true) // PCM
    view.setUint16(22, 1, true) // mono
    view.setUint32(24, sampleRate, true)
    view.setUint32(28, sampleRate * 2, true)
    view.setUint16(32, 2, true)
    view.setUint16(34, 16, true)
    tag(36, "data")
    view.setUint32(40, dataSize, true)
    for (let i = 0; i < samples.length; i++) {
        const sample = Math.max(-1, Math.min(1, samples[i]))
        view.setInt16(44 + i * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true)
    }
    return new Blob([bytes], { type: "audio/wav" })
}

type ClipSamples = { samples: Float32Array; sampleRate: number }

// A single local clip keeps both takes on the same playback clock. Stopping
// during the gap also stops the second take, even on mobile browsers.
export function joinTakes(first: ClipSamples, latest: ClipSamples) {
    if (first.sampleRate !== latest.sampleRate) return null
    const rate = first.sampleRate
    const offset = first.samples.length + Math.round(0.4 * rate)
    const samples = new Float32Array(offset + latest.samples.length)
    samples.set(first.samples)
    samples.set(latest.samples, offset)
    return { wav: wordWav(samples, rate), latestStart: offset / rate }
}

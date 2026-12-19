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

export function createWordBuffer(context: AudioContext, decoded: AudioBuffer, timing: WordTiming) {
    const samples = wordSamples(decoded.getChannelData(0), decoded.sampleRate, timing)
    if (!samples) return null

    const clip = context.createBuffer(1, samples.length, decoded.sampleRate)
    clip.copyToChannel(samples, 0)
    return clip
}

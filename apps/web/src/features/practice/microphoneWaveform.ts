const microphoneBarCount = 35
// Shape the two lobes of the meter while keeping their amplitude tied to the microphone.
const weights = Array.from({ length: microphoneBarCount }, (_, index) => {
    const x = index / (microphoneBarCount - 1)
    return Math.sin(Math.PI * x) ** 0.55 * (0.32 + 0.68 * Math.sin(2 * Math.PI * x) ** 2)
})

// A static meter is also used when the learner prefers reduced motion.
export const microphoneBarHeights = weights.map(weight => 5 + weight * 36)

export function startMicrophoneWaveform(
    stream: MediaStream,
    onFrame: (heights: readonly number[], voiceLevel: number) => void,
    isPaused?: () => boolean,
): () => void {
    let context: AudioContext | null = null
    let source: MediaStreamAudioSourceNode | null = null
    let analyser: AnalyserNode | null = null
    let frameId = 0
    let stopped = false

    function stop() {
        if (stopped) return
        stopped = true
        cancelAnimationFrame(frameId)
        source?.disconnect()
        analyser?.disconnect()
        if (context && context.state !== "closed") {
            void context.close().catch(error => console.warn("Could not close microphone visualizer:", error))
        }
    }

    try {
        context = new AudioContext()
        const audioContext = context
        const audioAnalyser = audioContext.createAnalyser()
        analyser = audioAnalyser
        audioAnalyser.fftSize = 2048
        source = audioContext.createMediaStreamSource(stream)
        // Analyse the existing microphone stream without playing it through the speakers.
        source.connect(audioAnalyser)

        const samples = new Float32Array(audioAnalyser.fftSize)
        const heights = new Array<number>(microphoneBarCount).fill(5)
        let lastTime: number | null = null
        let voiceLevel = 0

        function draw(time: number) {
            if (stopped) return
            if (isPaused?.()) {
                lastTime = null
                frameId = requestAnimationFrame(draw)
                return
            }

            const elapsed = lastTime === null ? 16 : Math.min(64, Math.max(1, time - lastTime))
            lastTime = time
            audioAnalyser.getFloatTimeDomainData(samples)

            let total = 0
            for (let bar = 0; bar < heights.length; bar++) {
                const start = Math.floor(bar * samples.length / heights.length)
                const end = Math.floor((bar + 1) * samples.length / heights.length)
                let sum = 0
                for (let sample = start; sample < end; sample++) {
                    sum += samples[sample] * samples[sample]
                }

                const rms = Math.sqrt(sum / (end - start))
                // Map quiet-to-loud speech (-55 to -15 dB) into the visible bar range.
                const decibels = 20 * Math.log10(Math.max(rms, 0.00001))
                const level = Math.min(1, Math.max(0, (decibels + 55) / 40))
                total += level
                const target = 5 + weights[bar] * level * 59
                // Fast attack, slower release; timing stays consistent across frame rates.
                const smoothing = 1 - Math.exp(-elapsed / (target > heights[bar] ? 60 : 180))
                heights[bar] += (target - heights[bar]) * smoothing
            }

            // The coach follows syllables, without reacting to every tiny change in the bars.
            const average = total / heights.length
            voiceLevel += (average - voiceLevel) * (1 - Math.exp(-elapsed / (average > voiceLevel ? 80 : 230)))
            onFrame(heights, voiceLevel)
            if (!stopped) frameId = requestAnimationFrame(draw)
        }

        void audioContext.resume().then(() => {
            if (!stopped) frameId = requestAnimationFrame(draw)
        }).catch(error => {
            if (!stopped) console.warn("Could not start microphone visualizer:", error)
            stop()
        })
    } catch (error) {
        console.warn("Could not start microphone visualizer:", error)
        stop()
    }

    return stop
}

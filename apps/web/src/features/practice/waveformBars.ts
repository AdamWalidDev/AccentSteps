export function waveformBars(samples: Float32Array, count: number) {
    const bars = Array.from({ length: count }, (_, i) => {
        const start = Math.floor(i * samples.length / count)
        const end = Math.floor((i + 1) * samples.length / count)
        let sum = 0
        for (let j = start; j < end; j++) sum += Math.abs(samples[j])
        return end > start ? sum / (end - start) : 0
    })
    const max = Math.max(...bars, 0.0001)
    return bars.map(value => 2 + (value / max) * 34)
}

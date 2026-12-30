export type ExampleSpeedProps = {
    slow: boolean
    onSlowChange: (slow: boolean) => void
}

export default function ExampleSpeed({ slow, onSlowChange, disabled }: ExampleSpeedProps & { disabled: boolean }) {
    return (
        <button type="button" className="example-speed" disabled={disabled}
            aria-label="Slow examples to 0.75×" aria-pressed={slow}
            title={slow ? "Return examples to normal speed" : "Slow examples to 0.75×"}
            onClick={() => onSlowChange(!slow)}>
            <span>0.75×</span>
        </button>
    )
}

import { useLanguage } from "../../language"
export type ExampleSpeedProps = {
    slow: boolean
    onSlowChange: (slow: boolean) => void
}

export default function ExampleSpeed({ slow, onSlowChange, disabled }: ExampleSpeedProps & { disabled: boolean }) {
    const { t } = useLanguage()
    const label = t("Slow examples to 0.75×", "إبطاء الأمثلة إلى 75٪ من السرعة العادية")
    return (
        <button type="button" className="example-speed" disabled={disabled}
            aria-label={label} aria-pressed={slow}
            title={slow ? t("Return examples to normal speed", "إعادة الأمثلة إلى السرعة العادية") : label}
            onClick={() => onSlowChange(!slow)}>
            <span dir="ltr">0.75×</span>
        </button>
    )
}

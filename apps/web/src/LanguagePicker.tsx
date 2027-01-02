import { useId, useRef } from "react"
import { useLanguage } from "./language"
import "./LanguagePicker.css"

function Globe() {
    return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.85" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="9.5" />
            <path d="M2.5 12h19M12 2.5c-5.8 5-5.8 14 0 19M12 2.5c5.8 5 5.8 14 0 19" />
        </svg>
    )
}

export function LanguageOptions({ onSelect }: { onSelect?: () => void }) {
    const { language, t, setLanguage } = useLanguage()
    const label = useId()
    return (
        <div className="language-options" role="group" aria-labelledby={label}>
            <div className="language-label" id={label}>
                <Globe />{t("App language", "لغة التطبيق")}
            </div>
            <div className="language-choices" dir="ltr">
                {(["en", "ar"] as const).map(option => (
                    <button key={option} type="button" lang={option} dir={option === "ar" ? "rtl" : "ltr"}
                        aria-pressed={language === option}
                        onClick={() => {
                            setLanguage(option)
                            onSelect?.()
                        }}>
                        {language === option && (
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                                strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="m4.5 12.5 4.5 4.5 10-10" />
                            </svg>
                        )}
                        {option === "ar" ? "العربية" : "English"}
                    </button>
                ))}
            </div>
        </div>
    )
}

export function LanguagePicker({ disabled }: { disabled?: boolean }) {
    const { t, ar } = useLanguage()
    const panel = useRef<HTMLDialogElement>(null)
    const id = useId()

    function openPicker(button: HTMLButtonElement) {
        const dialog = panel.current
        if (!dialog) return
        const rect = button.getBoundingClientRect()
        const distance = ar ? rect.left : document.documentElement.clientWidth - rect.right
        dialog.style.insetInlineEnd = Math.max(12, distance) + "px"
        dialog.style.top = Math.max(8, rect.bottom + 5) + "px"
        dialog.showModal()
    }

    return (
        <div className="language-picker">
            <button type="button" className="language-toggle" aria-haspopup="dialog" aria-controls={id}
                disabled={disabled} onClick={event => openPicker(event.currentTarget)}
                aria-label={t("App language · العربية", "لغة التطبيق · English")}>
                <Globe /><bdi lang="ar">العربية</bdi>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor"
                    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m4 6 4 4 4-4" />
                </svg>
            </button>
            <dialog ref={panel} id={id} className="language-panel" aria-label={t("App language", "لغة التطبيق")}
                onClick={event => {
                    if (event.target === event.currentTarget) event.currentTarget.close()
                }}>
                <LanguageOptions onSelect={() => panel.current?.close()} />
            </dialog>
        </div>
    )
}

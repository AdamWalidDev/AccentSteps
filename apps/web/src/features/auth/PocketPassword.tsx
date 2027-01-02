import { useLanguage } from "../../language"
import { useState } from "react"

type Props = {
    name: "password" | "confirm"
    label: string
    disabled: boolean
    creating?: boolean
}

export default function PocketPassword({ name, label, disabled, creating = false }: Props) {
    const { t } = useLanguage()
    const [revealed, setRevealed] = useState(false)
    const visible = revealed && !disabled
    const id = "pocket-" + name
    return (
        <>
            <label htmlFor={id}>{label}</label>
            <div className="pocket-password" onBlur={event => {
                if (!event.currentTarget.contains(event.relatedTarget)) setRevealed(false)
            }}>
                <input id={id} name={name} type={visible ? "text" : "password"}
                    autoComplete={creating ? "new-password" : "current-password"}
                    placeholder={creating ? undefined : t("Your password", "أدخل كلمة المرور")} dir="auto" required disabled={disabled}
                    minLength={creating ? 6 : undefined} maxLength={creating ? 256 : undefined}
                    aria-describedby={creating && name === "password" ? "password-hint" : undefined} />
                <button type="button" className="pocket-eye" aria-label={t(`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`,
                    `${visible ? "إخفاء" : "إظهار"} ${label}`)}
                    disabled={disabled}
                    onMouseDown={event => {
                        // Safari does not always focus a clicked button.
                        event.preventDefault()
                        event.currentTarget.focus()
                    }}
                    onClick={() => setRevealed(value => !value)}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                        <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" /><circle cx="12" cy="12" r="3" />
                        {visible && <path d="M3 3L21 21" />}
                    </svg>
                </button>
            </div>
        </>
    )
}

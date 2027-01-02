import { useId, useLayoutEffect, useRef } from "react"
import { createPortal } from "react-dom"
import type { PracticeNavigation } from "./usePracticeNavigation"
import { useLanguage } from "../../language"
import { LanguageOptions } from "../../LanguagePicker"
import { lessonTitle } from "../../locale"
import CoachFox from "./CoachFox"
import { passages } from "./passage"
import "./MobileMenu.css"

export type AccountAction = {
    label: string
    run: () => void
}

type MobileMenuProps = {
    menu: PracticeNavigation["menu"]
    account?: AccountAction
    currentId?: number
    disabled?: boolean
    onLessons?: () => void
    onPassage: (id: number) => void
}

const icons = {
    menu: "M3 5h18M3 12h18M3 19h18",
    close: "M5 5l14 14M19 5 5 19",
    book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
    mic: "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 10v2a7 7 0 0 0 14 0v-2m-7 7v3m-3 0h6",
    account: "M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5M9 12h12m-5-5 5 5-5 5",
}

function Icon({ name }: { name: keyof typeof icons }) {
    return (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={icons[name]} />
        </svg>
    )
}

export default function MobileMenu({ menu, account, currentId, disabled, onLessons, onPassage }: MobileMenuProps) {
    const { language, t } = useLanguage()
    const dialog = useRef<HTMLDialogElement>(null)
    const id = useId()

    useLayoutEffect(() => {
        if (menu.open) dialog.current?.showModal()
        else dialog.current?.close()
    }, [menu.open])

    return (
        <>
            <button type="button" className="menu-trigger" aria-label={t("Open menu", "فتح القائمة")} aria-haspopup="dialog"
                aria-controls={id} disabled={disabled} onClick={menu.show}>
                <Icon name="menu" />
            </button>
            {createPortal(
                <dialog ref={dialog} id={id} className="mobile-menu" aria-label={t("Navigation", "التنقّل")}
                    onCancel={event => {
                        event.preventDefault()
                        menu.close()
                    }}
                    onClick={event => {
                        if (event.target === event.currentTarget) menu.close()
                    }}>
                    <div className="menu-panel">
                        <div className="menu-brand">
                            <img src="/images/accentsteps-wordmark.svg" width="142" alt="AccentSteps" />
                            <button type="button" aria-label={t("Close menu", "إغلاق القائمة")} onClick={menu.close}>
                                <Icon name="close" />
                            </button>
                        </div>
                        <div className="menu-greeting">
                            <div>
                                <h2>{t("Hi there!", "أهلًا بك!")}</h2>
                                <p>{t("Ready to practise?", "جاهز للتدرّب؟")}</p>
                            </div>
                            <CoachFox pose="ready" />
                        </div>
                        <LanguageOptions />
                        <nav aria-label={t("Practice", "التدريب")}>
                            <button type="button" aria-current={currentId === undefined ? "page" : undefined}
                                onClick={onLessons ?? menu.close}>
                                <Icon name="book" /> {t("Lessons", "الدروس")}
                            </button>
                            {passages.map(passage => (
                                <button key={passage.id} type="button"
                                    aria-current={passage.id === currentId ? "page" : undefined}
                                    onClick={() => onPassage(passage.id)}>
                                    <Icon name="mic" /> {lessonTitle(passage.title, language)}
                                </button>
                            ))}
                        </nav>
                        {account && (
                            <footer>
                                <button type="button" onClick={() => menu.leave(account.run)}>
                                    <Icon name="account" /> {account.label}
                                </button>
                            </footer>
                        )}
                    </div>
                </dialog>,
                document.body
            )}
        </>
    )
}

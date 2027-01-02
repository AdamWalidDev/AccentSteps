import { useLanguage } from "../../language"
import type { PracticeNavigation } from "./usePracticeNavigation"

function showDiscardDialog(dialog: HTMLDialogElement | null) {
	dialog?.showModal()
}

export default function DiscardDialog({ discard, word }: { discard: PracticeNavigation["discard"]; word?: boolean }) {
	const { t } = useLanguage()
	if (!discard) return null
	return (
		<dialog
			ref={showDiscardDialog}
			onClose={discard.keep}
			className="discard-dialog"
			aria-labelledby="discard-title"
			aria-describedby="discard-description"
			onClick={event => {
				if (event.target === event.currentTarget) event.currentTarget.close()
			}}
		>
			<form method="dialog">
				<svg width="36" height="36" viewBox="0 0 32 32" fill="none" stroke="currentColor"
					strokeWidth="5" strokeLinecap="round" aria-hidden="true">
					<path d="M4 14v4M12 9v14M20 4v24M28 12v8" />
				</svg>
				<h2 id="discard-title">{t("Discard this recording?", "هل تريد حذف هذا التسجيل؟")}</h2>
				<p id="discard-description">{word
					? t("You’ll lose this take if you leave this word.", "ستفقد هذا التسجيل إذا تركت هذه الكلمة.")
					: t("You’ll lose this take if you leave this passage.", "ستفقد هذا التسجيل إذا تركت هذا النص.")}</p>
				<button type="submit" className="keep-recording">{t("Keep recording", "متابعة التسجيل")}</button>
				<button type="button" className="discard-recording" onClick={discard.leave}>
					{t("Discard recording", "حذف التسجيل")}
				</button>
			</form>
		</dialog>
	)
}

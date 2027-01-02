import { isolate, type Language } from "../../locale.ts"

// Keep both labels until render. A language change must not replay a check or lose its result.
export type RecorderMessage = { message: string; arabic?: string }

export function labels(message: string, arabic: string): RecorderMessage {
    return { message, arabic }
}

// Only server-supplied messages need translation at this boundary. Recovery and guest
// responses use the same score format. Keep the server’s rounding and quota wording.
const arabicResults = new Map([
    ["No speech detected. Your free check was used.", "لم نسمع كلامًا في التسجيل. استُخدم تقييمك المجاني."],
    ["Speech assessment was unavailable. Your free check was used.", "تعذّر تقييم النطق. استُخدم تقييمك المجاني."],
    ["No speech detected. Try recording again.", "لم نسمع كلامًا في التسجيل. جرّب التسجيل من جديد."],
    ["No speech detected. No extra check used. Try recording again.", "لم نسمع كلامًا في التسجيل. لم يُخصم تقييم إضافي. جرّب التسجيل من جديد."],
    ["No speech detected. One check used. Try recording again.", "لم نسمع كلامًا في التسجيل. خُصم تقييم واحد. جرّب التسجيل من جديد."],
    ["Speech assessment is still unavailable. No extra check was used.", "لا يزال تقييم النطق غير متاح. لم يُخصم تقييم إضافي."],
    ["Speech assessment is unavailable. You can retry once.", "تقييم النطق غير متاح الآن. يمكنك إعادة المحاولة مرة واحدة."],
    ["Speech assessment is unavailable. One check used. You can retry once for free.",
        "تقييم النطق غير متاح الآن. خُصم تقييم واحد. يمكنك إعادة المحاولة مرة واحدة مجانًا."],
])

export function recorderMessage(notice: RecorderMessage | null, language: Language, compact = false) {
    if (!notice?.message) return ""
    const { message, arabic } = notice
    const score = /^Pronunciation score: (\d+\/100)\.$/.exec(message)?.[1]
    if (language === "en") return compact && score ? `Overall ${score}` : message
    if (score) return `${compact ? "التقييم العام" : "درجة النطق"} ${isolate(score)}`
    return arabic ?? arabicResults.get(message) ?? message
}

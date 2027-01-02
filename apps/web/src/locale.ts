export type Language = "en" | "ar"

export function initialLanguage(link: string | null, saved: string | null): Language {
    if (link === "ar" || link === "en") return link
    return saved === "ar" ? "ar" : "en"
}

// Isolate English examples and numeric scores in Arabic text and accessible names.
export function isolate(text: string) {
    return "\u2066" + text + "\u2069"
}

const titles: Record<string, string> = {
    "A rainy day": "يوم ممطر",
    "The mountain hike": "رحلة جبلية",
    "The city at night": "المدينة ليلًا",
    "Ordering coffee": "طلب القهوة",
    "Making an appointment": "حجز موعد",
    "Giving a work update": "عرض مستجدات العمل",
}

const levels: Record<string, string> = {
    Beginner: "مبتدئ",
    Intermediate: "متوسط",
    Advanced: "متقدم",
}

export function lessonTitle(title: string, language: Language) {
    return language === "ar" ? titles[title] ?? title : title
}

export function levelName(difficulty: string, language: Language) {
    return language === "ar" ? levels[difficulty] ?? difficulty : difficulty
}

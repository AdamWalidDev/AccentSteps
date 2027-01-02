import { createContext, useContext } from "react"
import type { Language } from "./locale"

type Preference = {
    language: Language
    setLanguage: (language: Language) => void
}

export const LanguageContext = createContext<Preference | null>(null)

const translations = {
    en: (english: string) => english,
    ar: (_english: string, arabic: string) => arabic,
}

export function useLanguage() {
    const preference = useContext(LanguageContext)
    if (!preference) throw new Error("Missing language preference")
    const { language } = preference
    return { ...preference, ar: language === "ar", t: translations[language] }
}

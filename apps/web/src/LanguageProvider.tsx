import { useLayoutEffect, useState, type ReactNode } from 'react'
import { LanguageContext } from './language'
import { initialLanguage } from './locale'

const preferenceKey = 'accentsteps.language'

function readLanguage() {
  const link = new URL(location.href)
  const requested = link.searchParams.get('lang')
  let saved: string | null = null
  try {
    saved = localStorage.getItem(preferenceKey)
  } catch { /* The preference can also live in memory. */ }

  // Consume the language once, keeping the trial path, campaign and invitation.
  if (requested === 'ar' || requested === 'en') {
    link.searchParams.delete('lang')
    history.replaceState(history.state, '', link)
  }
  return initialLanguage(requested, saved)
}

const initial = readLanguage()

export default function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState(initial)
  useLayoutEffect(() => {
    document.documentElement.lang = language
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr'
    try {
      localStorage.setItem(preferenceKey, language)
    } catch { /* Private browsing can block storage. */ }
  }, [language])

  return <LanguageContext value={{ language, setLanguage }}>{children}</LanguageContext>
}

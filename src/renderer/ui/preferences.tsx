import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { translations, type Locale, type TranslationKey } from './translations.js'

export type ThemeMode = 'dark' | 'light'

const STORAGE_THEME_KEY = 'easyopenclaw.theme'
const STORAGE_LOCALE_KEY = 'easyopenclaw.locale'

interface UiPreferencesContextValue {
  theme: ThemeMode
  setTheme: (theme: ThemeMode) => void
  toggleTheme: () => void
  locale: Locale
  setLocale: (locale: Locale) => void
  t: (key: string, fallback?: string) => string
}

const UiPreferencesContext = createContext<UiPreferencesContextValue | null>(null)

function detectPreferredTheme(): ThemeMode {
  if (typeof window === 'undefined') {
    return 'dark'
  }

  const stored = window.localStorage.getItem(STORAGE_THEME_KEY)
  if (stored === 'dark' || stored === 'light') {
    return stored
  }

  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function detectPreferredLocale(): Locale {
  if (typeof window === 'undefined') {
    return 'zh-CN'
  }

  const stored = window.localStorage.getItem(STORAGE_LOCALE_KEY)
  if (stored === 'zh-CN' || stored === 'en-US') {
    return stored
  }

  const browserLocale = window.navigator.language.toLowerCase()
  return browserLocale.includes('zh') ? 'zh-CN' : 'en-US'
}

export function UiPreferencesProvider({
  children,
}: {
  children: React.ReactNode
}): React.ReactElement {
  const [theme, setTheme] = useState<ThemeMode>(detectPreferredTheme)
  const [locale, setLocale] = useState<Locale>(detectPreferredLocale)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
    window.localStorage.setItem(STORAGE_THEME_KEY, theme)
  }, [theme])

  useEffect(() => {
    document.documentElement.lang = locale
    window.localStorage.setItem(STORAGE_LOCALE_KEY, locale)
  }, [locale])

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
  }, [])

  const t = useCallback(
    (key: TranslationKey, fallback?: string) => {
      const currentPack = translations[locale] as Record<string, string>
      const fallbackPack = translations['en-US'] as Record<string, string>
      return currentPack[key] ?? fallbackPack[key] ?? fallback ?? key
    },
    [locale],
  )

  const value = useMemo<UiPreferencesContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      locale,
      setLocale,
      t,
    }),
    [theme, setTheme, toggleTheme, locale, setLocale, t],
  )

  return <UiPreferencesContext.Provider value={value}>{children}</UiPreferencesContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useUiPreferences(): UiPreferencesContextValue {
  const context = useContext(UiPreferencesContext)
  if (!context) {
    throw new Error('useUiPreferences must be used within UiPreferencesProvider')
  }
  return context
}

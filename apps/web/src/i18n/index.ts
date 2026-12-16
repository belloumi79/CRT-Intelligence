import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import fr from './locales/fr.json'
import en from './locales/en.json'
import ar from './locales/ar.json'

export const LANGUAGES = ['fr', 'en', 'ar'] as const
export type Language = (typeof LANGUAGES)[number]
export const RTL_LANGUAGES: readonly Language[] = ['ar']

const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('crt.lang') : null
const initial: Language = (LANGUAGES as readonly string[]).includes(stored ?? '') ? (stored as Language) : 'fr'

export function applyDocumentLanguage(lng: string) {
  if (typeof document === 'undefined') return
  document.documentElement.lang = lng
  document.documentElement.dir = (RTL_LANGUAGES as readonly string[]).includes(lng) ? 'rtl' : 'ltr'
}

void i18n.use(initReactI18next).init({
  resources: { fr: { translation: fr }, en: { translation: en }, ar: { translation: ar } },
  lng: initial,
  fallbackLng: 'fr',
  interpolation: { escapeValue: false },
})
applyDocumentLanguage(initial)
i18n.on('languageChanged', (lng) => {
  applyDocumentLanguage(lng)
  try { localStorage.setItem('crt.lang', lng) } catch { /* stockage indisponible */ }
})

export default i18n

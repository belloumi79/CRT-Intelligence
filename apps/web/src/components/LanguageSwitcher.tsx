import { useTranslation } from 'react-i18next'
import { LANGUAGES } from '../i18n'

const LABELS: Record<string, string> = { fr: 'FR', en: 'EN', ar: 'ع' }

export function LanguageSwitcher() {
  const { i18n } = useTranslation()
  return (
    <div className="flex rounded-md border border-white/20 text-xs" role="group" aria-label="Langue / Language / اللغة">
      {LANGUAGES.map((lng) => (
        <button key={lng} type="button" onClick={() => void i18n.changeLanguage(lng)}
          aria-pressed={i18n.language === lng}
          className={`px-2 py-1 font-semibold ${i18n.language === lng ? 'bg-thread text-white' : 'text-white/80 hover:text-white'}`}>
          {LABELS[lng]}
        </button>
      ))}
    </div>
  )
}

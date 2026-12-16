import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { localizedName, useCategories } from '../lib/useCategories'
import { EmptyState } from '../components/EmptyState'

const PILLARS = ['anticipate', 'analyze', 'innovate', 'connect'] as const

export default function Home() {
  const { t, i18n } = useTranslation()
  const { data: categories, loading, error } = useCategories()
  const active = categories.filter((c) => c.status === 'active')
  return (
    <>
      <section className="weave-bg text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 lg:grid-cols-[3fr_2fr] lg:py-24">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-thread">{t('brand.tagline')}</p>
            <h1 className="mt-4 text-3xl font-bold leading-tight sm:text-5xl">{t('home.heroTitle')}</h1>
            <p className="mt-6 max-w-2xl text-lg text-white/80">{t('home.heroText')}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/veille" className="btn-primary">{t('home.ctaWatch')}</Link>
              <Link to="/connexion" className="btn border border-white/30 text-white hover:bg-white/10">{t('home.ctaSpace')}</Link>
            </div>
          </div>
          <ul className="grid grid-cols-2 gap-3 self-center">
            {PILLARS.map((p) => (
              <li key={p} className="rounded-lg border border-white/15 bg-white/5 p-4">
                <p className="font-semibold text-thread">{t(`home.pillars.${p}`)}</p>
                <p className="mt-1 text-sm text-white/75">{t(`home.pillars.${p}Text`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12">
        <h2 className="text-xl font-bold">{t('home.latestTitle')}</h2>
        <div className="mt-4"><EmptyState title={t('section.empty')} hint={t('home.latestEmpty')} /></div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-16">
        <h2 className="text-xl font-bold">{t('home.domainsTitle')}</h2>
        <p className="mt-1 text-ink-soft">{t('home.domainsText')}</p>
        {loading && <p className="mt-4 text-ink-soft">{t('common.loading')}</p>}
        {error && <p className="mt-4 text-red-700">{t('common.error')} : {error}</p>}
        <ul className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-4" data-testid="domains">
          {active.map((c) => (
            <li key={c.id} className="rounded-md border border-warp bg-white px-4 py-3 text-sm font-medium">
              <span className="me-2 inline-block h-2 w-2 rounded-full bg-thread" />{localizedName(c, i18n.language)}
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

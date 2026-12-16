import { useTranslation } from 'react-i18next'
import { EmptyState, PageHeader } from '../components/EmptyState'

export function About() {
  const { t } = useTranslation()
  return (
    <>
      <PageHeader title={t('about.title')} />
      <div className="mx-auto max-w-3xl px-4 py-10">
        <p className="text-lg leading-relaxed">{t('about.text')}</p>
        <p className="mt-6 inline-block rounded bg-signal/15 px-3 py-1 text-sm text-ink">{t('about.pending')}</p>
      </div>
    </>
  )
}
export function Services() {
  const { t } = useTranslation()
  return (<><PageHeader title={t('services.title')} /><div className="mx-auto max-w-7xl px-4 py-10"><EmptyState title={t('section.empty')} hint={t('services.pending')} /></div></>)
}
export function Contact() {
  const { t } = useTranslation()
  return (<><PageHeader title={t('contact.title')} /><div className="mx-auto max-w-7xl px-4 py-10"><EmptyState title={t('contact.title')} hint={t('contact.pending')} /></div></>)
}
export function NotFound() {
  return <div className="mx-auto max-w-xl p-16 text-center"><p className="text-6xl font-bold text-warp">404</p></div>
}

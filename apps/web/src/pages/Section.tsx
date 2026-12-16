import { useTranslation } from 'react-i18next'
import { EmptyState, PageHeader } from '../components/EmptyState'

/** Rubrique publique alimentée par les contenus validés (modules veille / publications à venir). */
export default function Section({ navKey, textKey }: { navKey: string; textKey: string }) {
  const { t } = useTranslation()
  return (
    <>
      <PageHeader title={t(`nav.${navKey}`)} subtitle={t(`section.${textKey}`)} />
      <div className="mx-auto max-w-7xl px-4 py-10">
        <EmptyState title={t('section.empty')} hint={t('section.emptyHint')} />
      </div>
    </>
  )
}

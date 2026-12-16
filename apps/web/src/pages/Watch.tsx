import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../lib/supabase'
import { localizedName, useCategories } from '../lib/useCategories'
import { EmptyState, PageHeader } from '../components/EmptyState'

export interface SearchHit {
  id: string; title: string; summary: string | null; url: string | null; doi: string | null
  published_on: string | null; doc_type: string; access: 'open' | 'paywalled' | 'unknown'; language: string | null
  title_original: string; machine_translated: boolean
}

export default function Watch() {
  const { t, i18n } = useTranslation()
  const { data: categories } = useCategories()
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run(query: string, cat: string) {
    const { data, error: err } = await supabase.rpc('search_documents', { q: query, category: cat || null, lim: 30 })
    setError(err?.message ?? null)
    setHits((data ?? []) as SearchHit[])
  }
  useEffect(() => { void run('', '') }, [])
  function submit(e: FormEvent) { e.preventDefault(); void run(q, category) }

  return (
    <>
      <PageHeader title={t('nav.watch')} subtitle={t('section.watch')} />
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
        <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row" role="search">
          <input className="input flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('watch.search')} aria-label={t('watch.search')} />
          <select className="input sm:max-w-64" value={category} onChange={(e) => setCategory(e.target.value)} aria-label={t('watch.allDomains')}>
            <option value="">{t('watch.allDomains')}</option>
            {categories.filter((c) => c.status === 'active').map((c) => <option key={c.id} value={c.id}>{localizedName(c, i18n.language)}</option>)}
          </select>
          <button className="btn-primary" type="submit">{t('adminx.filter')}</button>
        </form>
        {error && <p className="text-sm text-red-700">{error}</p>}
        {hits === null ? <p className="text-ink-soft">{t('common.loading')}</p>
          : hits.length === 0 ? <EmptyState title={q || category ? t('watch.noResult') : t('section.empty')} hint={t('section.emptyHint')} />
          : (
            <>
              <p className="text-sm text-ink-soft">{hits.length} {t('watch.results')}</p>
              <ul className="space-y-3">
                {hits.map((h) => (
                  <li key={h.id} className="card">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                      <span className="rounded bg-loom px-2 py-0.5 uppercase">{h.doc_type}</span>
                      {h.published_on && <span>{new Date(h.published_on).toLocaleDateString(i18n.language)}</span>}
                      <span className={h.access === 'paywalled' ? 'text-signal' : 'text-thread-dark'}>
                        {h.access === 'paywalled' ? t('watch.paywalled') : h.access === 'open' ? t('watch.openAccess') : ''}
                      </span>
                    </div>
                    <h2 className="mt-2 text-lg font-semibold" lang={h.machine_translated ? 'fr' : undefined}>{h.title}</h2>
                    {h.machine_translated && (
                      <p className="text-xs italic text-ink-soft" title={h.title_original}>{t('tr.machine')} · <span lang="en">{t('tr.originalTitle')} : {h.title_original}</span></p>
                    )}
                    {h.summary && <p className="mt-1 text-sm text-ink-soft">{h.summary}</p>}
                    {(h.url || h.doi) && (
                      <a className="mt-3 inline-block text-sm font-semibold text-thread-dark underline" target="_blank" rel="noopener noreferrer"
                        href={h.url ?? `https://doi.org/${h.doi}`}>{t('watch.open')}{h.doi ? ` · DOI ${h.doi}` : ''}</a>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
      </div>
    </>
  )
}

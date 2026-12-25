// Pages publiques : radar technologique (Innovations) et publications validées du CRT.
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../lib/supabase'
import { EmptyState, PageHeader } from '../components/EmptyState'
import { RINGS, groupByRing } from '../lib/editorial'

interface Tech { id: string; name: string; description: string | null; trl: number | null; ring: string | null; rationale: string | null; published_at: string | null }
interface Pub { id: string; kind: string; title: string; summary: string | null; body: string | null; language: string; published_at: string | null }

export function Innovations() {
  const { t } = useTranslation()
  const [rows, setRows] = useState<Tech[] | null>(null)
  useEffect(() => { void supabase.from('technologies').select('id,name,description,trl,ring,rationale,published_at').eq('status', 'publie').order('name').then(({ data }) => setRows((data ?? []) as Tech[])) }, [])
  const g = groupByRing(rows ?? [])
  return (
    <>
      <PageHeader title={t('edi.radarTitle')} subtitle={t('edi.radarSubtitle')} />
      <div className="mx-auto max-w-7xl px-4 py-10">
        {rows === null ? <p className="text-ink-soft">{t('common.loading')}</p> : rows.length === 0 ? <EmptyState title={t('section.empty')} hint={t('edi.radarEmpty')} /> : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {[...RINGS].map((r) => (
              <section key={r} className="card">
                <h2 className="font-semibold">{t(`edi.rings.${r}`)}</h2>
                <p className="mb-3 text-xs text-ink-soft">{t(`edi.ringHint.${r}`)}</p>
                {g[r].length === 0 ? <p className="text-sm text-ink-soft">—</p> : <ul className="space-y-3">{g[r].map((x) => (
                  <li key={x.id}><p className="font-medium">{x.name}{x.trl ? <span className="ms-1 text-xs text-ink-soft">TRL {x.trl}</span> : null}</p>
                    {x.description && <p className="text-sm">{x.description}</p>}{x.rationale && <p className="text-xs text-ink-soft">{x.rationale}</p>}</li>
                ))}</ul>}
              </section>
            ))}
          </div>
        )}
      </div>
    </>
  )
}

export function Publications() {
  const { t, i18n } = useTranslation()
  const [rows, setRows] = useState<Pub[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => { void supabase.from('publications').select('id,kind,title,summary,body,language,published_at').eq('status', 'publie').order('published_at', { ascending: false }).limit(100).then(({ data }) => setRows((data ?? []) as Pub[])) }, [])
  return (
    <>
      <PageHeader title={t('nav.publications')} subtitle={t('edi.pubSubtitle')} />
      <div className="mx-auto max-w-4xl px-4 py-10">
        {rows === null ? <p className="text-ink-soft">{t('common.loading')}</p> : rows.length === 0 ? <EmptyState title={t('section.empty')} hint={t('edi.pubEmpty')} /> : (
          <ul className="space-y-3">{rows.map((p) => (
            <li key={p.id} className="card">
              <p className="text-xs text-ink-soft">{t(`edi.kinds.${p.kind}`)}{p.published_at ? ` · ${new Date(p.published_at).toLocaleDateString(i18n.language)}` : ''}</p>
              <h2 className="text-lg font-semibold" lang={p.language} dir={p.language === 'ar' ? 'rtl' : undefined}>{p.title}</h2>
              {p.summary && <p className="mt-1 text-sm">{p.summary}</p>}
              {p.body && <button type="button" className="mt-2 text-sm underline" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>{open === p.id ? t('edi.less') : t('edi.read')}</button>}
              {open === p.id && p.body && <div className="mt-3 whitespace-pre-line text-sm" lang={p.language} dir={p.language === 'ar' ? 'rtl' : undefined}>{p.body}</div>}
            </li>
          ))}</ul>
        )}
      </div>
    </>
  )
}

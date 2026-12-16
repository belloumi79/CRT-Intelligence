import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import { can } from '../../lib/roles'

const STATUSES = ['to_review', 'collected', 'analyzing', 'validated', 'published', 'rejected', 'archived'] as const
type Status = (typeof STATUSES)[number]
interface Doc { title_fr: string | null; abstract_fr: string | null; translation_status: string; relevance: number | null; metadata: { source_name?: string } | null; document_categories: { origin: string; categories: { name_fr: string; name_en: string; name_ar: string } | null }[]; id: string; title: string; abstract: string | null; url: string | null; doi: string | null; status: Status; published_on: string | null; is_demo: boolean; access: string }

/** Transitions proposées par l'interface (la base contrôle les droits). */
export function nextActions(status: Status, canPublish: boolean): Status[] {
  const out: Status[] = []
  if (['collected', 'analyzing', 'to_review'].includes(status)) { if (canPublish) out.push('validated'); out.push('rejected') }
  if (status === 'validated' && canPublish) out.push('published')
  if (status === 'published' || status === 'rejected') out.push('archived')
  return out
}

export default function Documents() {
  const { t, i18n } = useTranslation()
  const { roles } = useAuth()
  const canPublish = can(roles, 'documents.publish')
  const [status, setStatus] = useState<Status>('to_review')
  const [docs, setDocs] = useState<Doc[]>([])
  const [msg, setMsg] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('documents')
      .select('id,title,abstract,title_fr,abstract_fr,translation_status,url,doi,status,published_on,is_demo,access,relevance,metadata,document_categories(origin,categories(name_fr,name_en,name_ar))').eq('status', status)
      .order('relevance', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false }).limit(50)
    setMsg(error?.message ?? null); setDocs((data ?? []) as unknown as Doc[])
  }, [status])
  useEffect(() => { void load() }, [load])

  async function move(d: Doc, to: Status) {
    const { error } = await supabase.from('documents').update({ status: to }).eq('id', d.id)
    setMsg(error?.message ?? null); void load()
  }
  async function setTranslation(d: Doc, to: 'reviewed' | 'pending') {
    const patch = to === 'pending' ? { translation_status: 'pending', translation_attempts: 0 } : { translation_status: 'reviewed' }
    const { error } = await supabase.from('documents').update(patch).eq('id', d.id)
    setMsg(error?.message ?? null); void load()
  }
  const label: Record<string, string> = { validated: 'validate', published: 'publish', rejected: 'reject', archived: 'archive' }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('adminx.documents')}</h1>
      <div className="flex flex-wrap gap-1" role="tablist">
        {STATUSES.map((s) => (
          <button key={s} type="button" role="tab" aria-selected={s === status} onClick={() => setStatus(s)}
            className={`rounded-full px-3 py-1 text-sm ${s === status ? 'bg-ink text-white' : 'bg-white text-ink-soft border border-warp'}`}>{t(`adminx.st.${s}`)}</button>
        ))}
      </div>
      {msg && <p className="text-sm text-red-700">{msg}</p>}
      {docs.length === 0 ? <p className="card text-ink-soft">{t('adminx.emptyDocs')}</p> : (
        <ul className="space-y-3">
          {docs.map((d) => (
            <li key={d.id} className="card">
              <div className="flex flex-wrap gap-2 text-xs text-ink-soft">
                {d.published_on && <span>{new Date(d.published_on).toLocaleDateString(i18n.language)}</span>}
                <span>{d.access}</span>
                {d.metadata?.source_name && <span>· {d.metadata.source_name}</span>}
                {d.relevance !== null && <span className="font-semibold text-thread-dark">{t('adminx.relevance')} {Math.round(d.relevance * 100)} %</span>}
                {d.is_demo && <span className="rounded bg-signal/20 px-2">{t('common.demo')}</span>}
              </div>
              <h2 className="mt-1 font-semibold">{d.title_fr ?? d.title}</h2>
              {(d.abstract_fr ?? d.abstract) && <p className="mt-1 line-clamp-3 text-sm text-ink-soft">{d.abstract_fr ?? d.abstract}</p>}
              <TranslationNote status={d.translation_status} />
              {d.title_fr && (
                <details className="mt-1 text-xs text-ink-soft">
                  <summary className="cursor-pointer">{t('tr.original')}</summary>
                  <p className="mt-1 font-semibold" lang="en">{d.title}</p>
                  {d.abstract && <p className="mt-1 line-clamp-6" lang="en">{d.abstract}</p>}
                </details>
              )}
              {d.document_categories.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {d.document_categories.map((dc, i) => dc.categories && (
                    <span key={i} className="rounded-full bg-loom px-2 py-0.5 text-xs" title={dc.origin === 'auto' ? t('adminx.autoClass') : ''}>
                      {i18n.language === 'ar' ? dc.categories.name_ar : i18n.language === 'en' ? dc.categories.name_en : dc.categories.name_fr}{dc.origin === 'auto' ? ' ·auto' : ''}
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {(d.url || d.doi) && <a className="text-sm text-thread-dark underline" target="_blank" rel="noopener noreferrer" href={d.url ?? `https://doi.org/${d.doi}`}>{t('watch.open')}</a>}
                {d.translation_status === 'done' && <button type="button" className="btn-ghost" onClick={() => void setTranslation(d, 'reviewed')}>{t('tr.approve')}</button>}
                {['done', 'failed', 'reviewed'].includes(d.translation_status) && <button type="button" className="btn-ghost" onClick={() => void setTranslation(d, 'pending')}>{t('tr.retry')}</button>}
                {nextActions(d.status, canPublish).map((to) => (
                  <button key={to} type="button" className={to === 'published' ? 'btn-primary' : 'btn-ghost'} onClick={() => void move(d, to)}>{t(`adminx.${label[to]}`)}</button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function TranslationNote({ status }: { status: string }) {
  const { t } = useTranslation()
  if (status === 'not_needed') return null
  const cls = status === 'failed' ? 'text-red-700' : status === 'reviewed' ? 'text-thread-dark' : 'text-ink-soft'
  return <p className={`mt-1 text-xs italic ${cls}`}>{t(`tr.st.${status}`)}</p>
}

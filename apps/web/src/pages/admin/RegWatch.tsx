// Module « Veille réglementaire et institutionnelle » (espace équipe CRT).
// Données : tables reg_* (RLS : lecture équipe, validation experts/direction/admin, sources admin).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import {
  DOMAINS, SUBSECTORS, canSubmitValidation, countBy, groupBySection, levelClass, levelsFor, parseTunisHours, utcToTunis,
  type Level, type RegAnalysis, type RegArticle, type Validation,
} from '../../lib/regwatch'

const TABS = ['dashboard', 'publications', 'jort', 'impacts', 'validation', 'sources'] as const
type Tab = (typeof TABS)[number]
const ARTICLE_COLS = 'id,position,section,text_type,text_number,text_date,title,title_ar,page_number,original_text,storage_path,relevance_score,relevance_level,matched_keywords,domains,subsectors,processing_status,created_at,reg_documents!inner(id,kind,title,publication_number,publication_date,original_url,storage_path,reg_sources!inner(code,name))'
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()

function Badge({ level }: { level: Level | string }) {
  const { t } = useTranslation()
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${levelClass(level)}`}>{t(`reg.lvl.${level}`)}</span>
}

async function signedUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null
  const { data } = await supabase.storage.from('regulatory').createSignedUrl(path, 600)
  return data?.signedUrl ?? null
}
async function openArchive(path: string | null | undefined) {
  const url = await signedUrl(path)
  if (url) window.open(url, '_blank', 'noopener')
}

export default function RegWatch() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const tab = (TABS as readonly string[]).includes(params.get('tab') ?? '') ? params.get('tab') as Tab : 'dashboard'
  const [open, setOpen] = useState<RegArticle | null>(null)
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t('reg.title')}</h1>
        <p className="mt-1 max-w-3xl text-sm text-ink-soft">{t('reg.subtitle')}</p>
      </div>
      <div className="flex flex-wrap gap-1" role="tablist">
        {TABS.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={k === tab} onClick={() => setParams({ tab: k })}
            className={`rounded-full px-3 py-1 text-sm ${k === tab ? 'bg-ink text-white' : 'border border-warp bg-white text-ink-soft'}`}>{t(`reg.tabs.${k}`)}</button>
        ))}
      </div>
      {tab === 'dashboard' && <DashboardTab onOpen={setOpen} />}
      {tab === 'publications' && <ArticleList onOpen={setOpen} />}
      {tab === 'jort' && <JortTab onOpen={setOpen} />}
      {tab === 'impacts' && <ImpactsTab onOpen={setOpen} />}
      {tab === 'validation' && <ValidationTab />}
      {tab === 'sources' && <SourcesTab />}
      {open && <ArticleDrawer article={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

// ---------------------------------------------------------------------
function DashboardTab({ onOpen }: { onOpen: (a: RegArticle) => void }) {
  const { t, i18n } = useTranslation()
  const [kpi, setKpi] = useState<Record<string, number>>({})
  const [alerts, setAlerts] = useState<{ id: string; alert_level: string; title: string; message: string | null; created_at: string; reg_articles: RegArticle | null }[]>([])
  const [sources, setSources] = useState<{ id: string; name: string; is_active: boolean; last_success_at: string | null; consecutive_failures: number; last_error: string | null }[]>([])
  useEffect(() => {
    void (async () => {
      const c = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0
      const [week, relevant, al, toVal, ko] = await Promise.all([
        c(supabase.from('reg_articles').select('id', { count: 'exact', head: true }).gte('created_at', daysAgo(7))),
        c(supabase.from('reg_articles').select('id', { count: 'exact', head: true }).gte('created_at', daysAgo(30)).in('relevance_level', ['elevee', 'moyenne'])),
        c(supabase.from('reg_alerts').select('id', { count: 'exact', head: true }).gte('created_at', daysAgo(30))),
        c(supabase.from('reg_analyses').select('id', { count: 'exact', head: true }).eq('human_validation_status', 'a_valider')),
        c(supabase.from('reg_sources').select('id', { count: 'exact', head: true }).gt('consecutive_failures', 0)),
      ])
      setKpi({ week, relevant, alerts: al, toValidate: toVal, sourcesKo: ko })
      const { data: a } = await supabase.from('reg_alerts').select(`id,alert_level,title,message,created_at,reg_articles(${ARTICLE_COLS})`).order('created_at', { ascending: false }).limit(8)
      setAlerts((a ?? []) as unknown as typeof alerts)
      const { data: s } = await supabase.from('reg_sources').select('id,name,is_active,last_success_at,consecutive_failures,last_error').order('name')
      setSources((s ?? []) as typeof sources)
    })()
  }, [])
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {(['week', 'relevant', 'alerts', 'toValidate', 'sourcesKo'] as const).map((k) => (
          <div key={k} className="card"><p className="text-3xl font-bold">{kpi[k] ?? '…'}</p><p className="text-xs text-ink-soft">{t(`reg.kpi.${k}`)}</p></div>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div>
          <h2 className="mb-2 text-lg font-semibold">{t('reg.latestAlerts')}</h2>
          {alerts.length === 0 ? <p className="card text-ink-soft">{t('reg.noAlerts')}</p> : (
            <ul className="space-y-2">
              {alerts.map((a) => (
                <li key={a.id} className="card">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                    <span className={`rounded-full px-2 py-0.5 font-medium ${a.alert_level === 'importante' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>{t(`reg.alert.${a.alert_level}`)}</span>
                    <span>{a.reg_articles?.reg_documents?.reg_sources?.name}</span>
                    <span>{new Date(a.created_at).toLocaleDateString(i18n.language)}</span>
                  </div>
                  <p className="mt-1 font-medium">{a.title}</p>
                  {a.message && <p className="text-sm text-ink-soft">{a.message}</p>}
                  {a.reg_articles && <button type="button" className="btn-ghost mt-2" onClick={() => onOpen(a.reg_articles!)}>{t('reg.details')}</button>}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h2 className="mb-2 text-lg font-semibold">{t('reg.sourcesHealth')}</h2>
          <ul className="card divide-y divide-warp p-0">
            {sources.map((s) => (
              <li key={s.id} className="flex items-start gap-2 p-3 text-sm">
                <span aria-hidden className={`mt-1.5 h-2 w-2 rounded-full ${!s.is_active ? 'bg-gray-300' : s.consecutive_failures > 0 ? 'bg-red-500' : 'bg-green-500'}`} />
                <div><p className="font-medium">{s.name}</p>
                  <p className="text-xs text-ink-soft">{t('reg.lastSuccess')} : {s.last_success_at ? new Date(s.last_success_at).toLocaleString(i18n.language) : '—'}</p>
                  {s.consecutive_failures > 0 && <p className="text-xs text-red-700">{s.last_error}</p>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
function ArticleList({ onOpen, domain: fixedDomain, documentId }: { onOpen: (a: RegArticle) => void; domain?: string; documentId?: string }) {
  const { t, i18n } = useTranslation()
  const [source, setSource] = useState('')
  const [level, setLevel] = useState<'pertinents' | 'tous' | Level>(documentId ? 'tous' : 'pertinents')
  const [domain, setDomain] = useState(fixedDomain ?? '')
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<RegArticle[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [sources, setSources] = useState<{ code: string; name: string }[]>([])
  useEffect(() => { void supabase.from('reg_sources').select('code,name').order('name').then(({ data }) => setSources(data ?? [])) }, [])
  useEffect(() => { if (fixedDomain !== undefined) setDomain(fixedDomain) }, [fixedDomain])

  const load = useCallback(async () => {
    let query = supabase.from('reg_articles').select(ARTICLE_COLS).in('relevance_level', levelsFor(level))
    if (documentId) query = query.eq('document_id', documentId)
    if (source) query = query.eq('reg_documents.reg_sources.code', source)
    if (domain) query = (SUBSECTORS as readonly string[]).includes(domain) ? query.contains('subsectors', [domain]) : query.contains('domains', [domain])
    if (q.trim()) query = query.ilike('title', `%${q.trim()}%`)
    query = documentId ? query.order('position') : query.order('created_at', { ascending: false }).order('relevance_score', { ascending: false })
    const { data, error } = await query.limit(documentId ? 200 : 100)
    setErr(error?.message ?? null); setRows((data ?? []) as unknown as RegArticle[])
  }, [source, level, domain, q, documentId])
  useEffect(() => { void load() }, [load])

  const grouped = useMemo(() => (documentId ? groupBySection(rows) : [['', rows] as [string, RegArticle[]]]), [rows, documentId])
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {!documentId && (
          <select className="input w-auto" value={source} onChange={(e) => setSource(e.target.value)} aria-label={t('reg.source')}>
            <option value="">{t('reg.allSources')}</option>
            {sources.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
          </select>
        )}
        <select className="input w-auto" value={level} onChange={(e) => setLevel(e.target.value as typeof level)} aria-label={t('adminx.relevance')}>
          <option value="pertinents">{t('reg.allLevels')}</option>
          <option value="tous">{t('reg.anyLevel')}</option>
          {(['elevee', 'moyenne', 'faible', 'aucune'] as const).map((l) => <option key={l} value={l}>{t(`reg.lvl.${l}`)}</option>)}
        </select>
        {fixedDomain === undefined && (
          <select className="input w-auto" value={domain} onChange={(e) => setDomain(e.target.value)} aria-label={t('reg.domains')}>
            <option value="">{t('reg.allDomains')}</option>
            {[...SUBSECTORS, ...DOMAINS].map((d) => <option key={d} value={d}>{t(`reg.dom.${d}`)}</option>)}
          </select>
        )}
        <input className="input w-64" type="search" placeholder={t('reg.search')} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {err && <p className="text-sm text-red-700">{err}</p>}
      {rows.length === 0 ? <p className="card text-ink-soft">{t('reg.empty')}</p> : grouped.map(([section, list]) => (
        <div key={section || 'all'}>
          {section && <h3 className="mb-1 mt-3 text-sm font-semibold text-ink-soft">{section}</h3>}
          <ul className="card divide-y divide-warp p-0">
            {list.map((a) => (
              <li key={a.id} className="flex flex-col gap-1 p-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                    <Badge level={a.relevance_level} />
                    {!documentId && <span>{a.reg_documents?.reg_sources?.name}</span>}
                    {(a.text_date ?? a.reg_documents?.publication_date) && <span>{new Date(a.text_date ?? a.reg_documents!.publication_date!).toLocaleDateString(i18n.language)}</span>}
                    {a.page_number && <span>{t('reg.page')} {a.page_number}</span>}
                    {[...a.subsectors, ...a.domains].slice(0, 4).map((d) => <span key={d} className="rounded bg-loom px-1.5">{t(`reg.dom.${d}`, d)}</span>)}
                  </div>
                  <p className="mt-1 text-sm font-medium">{a.title}</p>
                  {a.title_ar && <p dir="rtl" lang="ar" className="text-sm text-ink-soft">{a.title_ar}</p>}
                </div>
                <button type="button" className="btn-ghost shrink-0" onClick={() => onOpen(a)}>{t('reg.details')}</button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------
function AnalysisBlocks({ article, analysis }: { article: RegArticle; analysis: RegAnalysis | null }) {
  const { t } = useTranslation()
  const official = analysis?.official_excerpt || article.original_text?.slice(0, 1500)
  return (
    <div className="space-y-3">
      <section className="rounded border-s-4 border-ink bg-white p-3">
        <h4 className="font-semibold">{t('reg.officialText')}</h4>
        <p className="text-xs text-ink-soft">{t('reg.officialHint')}</p>
        {official ? <p className="mt-2 whitespace-pre-line text-sm">{official}</p> : <p className="mt-2 text-sm text-ink-soft">—</p>}
      </section>
      {!analysis ? <p className="text-sm text-ink-soft">{t('reg.noAnalysis')}</p> : (
        <>
          <section className="rounded border-s-4 border-sky-400 bg-sky-50 p-3">
            <h4 className="font-semibold">{t('reg.aiSummary')}</h4>
            <p className="text-xs text-ink-soft">{t('reg.aiHint')} {analysis.ai_model && `(${analysis.ai_model})`}</p>
            <p className="mt-2 text-sm">{analysis.ai_summary || '—'}</p>
            {analysis.obligations.length > 0 && <><p className="mt-2 text-xs font-semibold">{t('reg.obligations')}</p><ul className="list-disc ps-5 text-sm">{analysis.obligations.map((o, i) => <li key={i}>{o.text}{o.article ? ` (${o.article})` : ''}</li>)}</ul></>}
            {analysis.deadlines.length > 0 && <><p className="mt-2 text-xs font-semibold">{t('reg.deadlines')}</p><ul className="list-disc ps-5 text-sm">{analysis.deadlines.map((d, i) => <li key={i}>{d.date} : {d.event}</li>)}</ul></>}
          </section>
          <section className="rounded border-s-4 border-amber-400 bg-amber-50 p-3">
            <h4 className="font-semibold">{t('reg.impact')}</h4>
            <p className="text-xs text-ink-soft">{t('reg.impactHint')}</p>
            <p className="mt-2 text-sm">{analysis.impact_analysis || '—'}</p>
            {analysis.affected_companies && <p className="mt-1 text-sm"><span className="font-semibold">{t('reg.companies')} : </span>{analysis.affected_companies}</p>}
          </section>
          <section className="rounded border-s-4 border-red-400 bg-red-50 p-3">
            <h4 className="font-semibold">{t('reg.toCheck')}</h4>
            {analysis.points_to_validate.length ? <ul className="list-disc ps-5 text-sm">{analysis.points_to_validate.map((p, i) => <li key={i}>{p}</li>)}</ul> : <p className="text-sm">—</p>}
            <p className="mt-2 text-xs">{t('reg.validatedBy')} : <strong>{t(`reg.val.${analysis.human_validation_status}`)}</strong>{analysis.validation_note ? ` · ${analysis.validation_note}` : ''}</p>
          </section>
        </>
      )}
    </div>
  )
}

function ArticleDrawer({ article, onClose }: { article: RegArticle; onClose: () => void }) {
  const { t } = useTranslation()
  const [analysis, setAnalysis] = useState<RegAnalysis | null>(null)
  useEffect(() => {
    void supabase.from('reg_analyses').select('*').eq('article_id', article.id).order('created_at', { ascending: false }).limit(1)
      .then(({ data }) => setAnalysis((data?.[0] ?? null) as RegAnalysis | null))
  }, [article.id])
  const doc = article.reg_documents
  const archive = article.storage_path ?? (doc?.kind !== 'edition' ? doc?.storage_path : null)
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" role="dialog" aria-modal="true" aria-label={article.title} onClick={onClose}>
      <div className="h-full w-full max-w-2xl overflow-y-auto bg-loom p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
              <Badge level={article.relevance_level} /><span>{doc?.reg_sources?.name}</span>
              {doc?.publication_number && <span>{t('reg.editionNo', { n: doc.publication_number })}</span>}
              {article.page_number && <span>{t('reg.page')} {article.page_number}</span>}
              {article.section && <span>{article.section}</span>}
            </div>
            <h3 className="mt-1 text-lg font-semibold">{article.title}</h3>
            {article.title_ar && <p dir="rtl" lang="ar" className="text-ink-soft">{article.title_ar}</p>}
          </div>
          <button type="button" className="btn-ghost" onClick={onClose}>{t('reg.close')}</button>
        </div>
        <div className="my-3 flex flex-wrap gap-2">
          {doc?.original_url && <a className="btn-ghost" href={doc.original_url} target="_blank" rel="noreferrer">{t('reg.openOriginal')}</a>}
          {archive && <button type="button" className="btn-ghost" onClick={() => void openArchive(archive)}>{t('reg.openArchive')}</button>}
        </div>
        {article.matched_keywords.length > 0 && <p className="mb-3 text-xs text-ink-soft">{t('reg.keywords')} : {article.matched_keywords.join(', ')}</p>}
        <AnalysisBlocks article={article} analysis={analysis} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
function JortTab({ onOpen }: { onOpen: (a: RegArticle) => void }) {
  const { t, i18n } = useTranslation()
  const [editions, setEditions] = useState<{ id: string; title: string; publication_number: string | null; publication_date: string | null; storage_path: string | null; original_url: string; metadata: { texts?: number } }[]>([])
  const [sel, setSel] = useState<string | null>(null)
  useEffect(() => {
    void supabase.from('reg_documents').select('id,title,publication_number,publication_date,storage_path,original_url,metadata').eq('kind', 'edition')
      .order('publication_date', { ascending: false }).limit(20).then(({ data }) => {
        setEditions((data ?? []) as typeof editions); if (data?.[0]) setSel(data[0].id)
      })
  }, [])
  const ed = editions.find((e) => e.id === sel)
  if (!editions.length) return <p className="card text-ink-soft">{t('reg.noEdition')}</p>
  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <ul className="space-y-1">
        {editions.map((e) => (
          <li key={e.id}><button type="button" onClick={() => setSel(e.id)}
            className={`w-full rounded px-3 py-2 text-start text-sm ${e.id === sel ? 'bg-ink text-white' : 'bg-white hover:bg-warp/50'}`}>
            {t('reg.editionNo', { n: e.publication_number })}<br /><span className="text-xs opacity-80">{e.publication_date && new Date(e.publication_date).toLocaleDateString(i18n.language)}</span>
          </button></li>
        ))}
      </ul>
      {ed && (
        <div className="space-y-3">
          <div className="card flex flex-wrap items-center justify-between gap-2">
            <div><p className="font-semibold">{ed.title}</p>{ed.metadata?.texts && <p className="text-xs text-ink-soft">{t('reg.texts', { count: ed.metadata.texts })}</p>}</div>
            <div className="flex gap-2">
              {ed.storage_path && <button type="button" className="btn-primary" onClick={() => void openArchive(ed.storage_path)}>{t('reg.pdfEdition')}</button>}
              <a className="btn-ghost" href={ed.original_url} target="_blank" rel="noreferrer">{t('reg.openOriginal')}</a>
            </div>
          </div>
          <ArticleList key={ed.id} onOpen={onOpen} documentId={ed.id} />
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------
function ImpactsTab({ onOpen }: { onOpen: (a: RegArticle) => void }) {
  const { t } = useTranslation()
  const [rows, setRows] = useState<{ domains: string[]; subsectors: string[] }[]>([])
  const [domain, setDomain] = useState<string | null>(null)
  useEffect(() => {
    void supabase.from('reg_articles').select('domains,subsectors').in('relevance_level', ['elevee', 'moyenne']).gte('created_at', daysAgo(90)).limit(2000)
      .then(({ data }) => setRows(data ?? []))
  }, [])
  const doms = countBy(rows, 'domains'), subs = countBy(rows, 'subsectors')
  const max = Math.max(1, ...doms.map(([, n]) => n), ...subs.map(([, n]) => n))
  const Bars = ({ list }: { list: [string, number][] }) => (
    <ul className="space-y-1">
      {list.map(([d, n]) => (
        <li key={d}><button type="button" onClick={() => setDomain(d)} className={`w-full rounded px-2 py-1 text-start text-sm ${domain === d ? 'bg-warp/60' : 'hover:bg-warp/30'}`}>
          <div className="flex justify-between"><span>{t(`reg.dom.${d}`, d)}</span><span className="text-ink-soft">{n}</span></div>
          <div className="mt-1 h-1.5 rounded bg-warp/40"><div className="h-1.5 rounded bg-thread-dark" style={{ width: `${(n / max) * 100}%` }} /></div>
        </button></li>
      ))}
    </ul>
  )
  return (
    <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
      <div className="card space-y-4">
        <div><h3 className="mb-2 text-sm font-semibold">{t('reg.byDomain')}</h3><Bars list={doms} /></div>
        <div><h3 className="mb-2 text-sm font-semibold">{t('reg.bySubsector')}</h3><Bars list={subs} /></div>
      </div>
      <div>{domain ? <ArticleList onOpen={onOpen} domain={domain} /> : <p className="card text-ink-soft">{t('reg.pickDomain')}</p>}</div>
    </div>
  )
}

// ---------------------------------------------------------------------
function ValidationTab() {
  const { t } = useTranslation()
  const { roles } = useAuth()
  const canValidate = roles.some((r) => ['admin', 'expert', 'direction'].includes(r))
  const [items, setItems] = useState<(RegAnalysis & { reg_articles: RegArticle | null })[]>([])
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<string | null>(null)
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('reg_analyses').select(`*,reg_articles(${ARTICLE_COLS})`).eq('human_validation_status', 'a_valider').order('created_at', { ascending: false }).limit(30)
    setMsg(error?.message ?? null); setItems((data ?? []) as unknown as typeof items)
  }, [])
  useEffect(() => { void load() }, [load])
  async function decide(a: RegAnalysis, status: Validation) {
    const note = notes[a.id] ?? ''
    if (!canSubmitValidation(status, note)) { setMsg(t('reg.noteRequired')); return }
    const { error } = await supabase.from('reg_analyses').update({ human_validation_status: status, validation_note: note.trim() || null }).eq('id', a.id)
    setMsg(error?.message ?? null); if (!error) void load()
  }
  return (
    <div className="space-y-4">
      {!canValidate && <p className="text-sm text-ink-soft">{t('reg.onlyExperts')}</p>}
      {msg && <p role="status" className="text-sm text-red-700">{msg}</p>}
      {items.length === 0 ? <p className="card text-ink-soft">{t('reg.noValidation')}</p> : items.map((a) => a.reg_articles && (
        <div key={a.id} className="card space-y-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft"><Badge level={a.relevance_level} /><span>{a.reg_articles.reg_documents?.reg_sources?.name}</span>{a.reg_articles.page_number && <span>{t('reg.page')} {a.reg_articles.page_number}</span>}</div>
            <p className="mt-1 font-medium">{a.reg_articles.title}</p>
            {a.reg_articles.reg_documents?.original_url && <a className="text-sm underline" href={a.reg_articles.reg_documents.original_url} target="_blank" rel="noreferrer">{t('reg.openOriginal')}</a>}
          </div>
          <AnalysisBlocks article={a.reg_articles} analysis={a} />
          {canValidate && (
            <div className="space-y-2">
              <textarea className="input" rows={2} placeholder={t('reg.note')} value={notes[a.id] ?? ''} onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })} />
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn-primary" onClick={() => void decide(a, 'validee')}>{t('reg.validate')}</button>
                <button type="button" className="btn-ghost" onClick={() => void decide(a, 'corrigee')}>{t('reg.correct')}</button>
                <button type="button" className="btn-ghost text-red-700" onClick={() => void decide(a, 'rejetee')}>{t('reg.reject')}</button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------
interface RegSource { id: string; code: string; name: string; base_url: string; is_active: boolean; checks_per_day: number; config: { hours_utc?: number[] } & Record<string, unknown>; last_checked_at: string | null; last_success_at: string | null; last_error: string | null; consecutive_failures: number }
function SourcesTab() {
  const { t, i18n } = useTranslation()
  const { roles } = useAuth()
  const isAdmin = roles.includes('admin')
  const canRun = isAdmin || roles.includes('veille')
  const [rows, setRows] = useState<RegSource[]>([])
  const [hours, setHours] = useState<Record<string, string>>({})
  const [logs, setLogs] = useState<{ id: string; started_at: string; status: string; documents_found: number; documents_new: number; documents_downloaded: number; documents_processed: number; errors: string[]; duration_ms: number | null; reg_sources: { name: string } | null }[]>([])
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [running, setRunning] = useState<string | null>(null)
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('reg_sources').select('*').order('name')
    if (error) setMsg({ ok: false, text: error.message })
    const list = (data ?? []) as RegSource[]
    setRows(list); setHours(Object.fromEntries(list.map((s) => [s.id, utcToTunis(s.config?.hours_utc ?? []).join(', ')])))
    const { data: l } = await supabase.from('reg_scraping_logs').select('id,started_at,status,documents_found,documents_new,documents_downloaded,documents_processed,errors,duration_ms,reg_sources(name)').order('started_at', { ascending: false }).limit(25)
    setLogs((l ?? []) as unknown as typeof logs)
  }, [])
  useEffect(() => { void load() }, [load])

  async function save(s: RegSource, patch: Partial<RegSource>) {
    const { error } = await supabase.from('reg_sources').update(patch).eq('id', s.id)
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('reg.saved') }); void load()
  }
  async function saveHours(s: RegSource) {
    const h = parseTunisHours(hours[s.id] ?? '')
    if (!h) { setMsg({ ok: false, text: t('reg.hoursHint') }); return }
    await save(s, { config: { ...s.config, hours_utc: h }, ...(h.length ? { checks_per_day: h.length } : {}) })
  }
  async function run(s: RegSource) {
    setRunning(s.code); setMsg({ ok: true, text: t('reg.running') })
    const { data, error } = await supabase.functions.invoke('regwatch', { body: { source: s.code, force: true } })
    const r = (data as { report?: Record<string, { error?: string; found?: number; created?: number; downloaded?: number }> } | null)?.report?.[s.code]
    if (error || !r || r.error) setMsg({ ok: false, text: t('reg.runError', { error: r?.error ?? error?.message ?? '?' }) })
    else setMsg({ ok: true, text: t('reg.runDone', { found: r.found ?? 0, created: r.created ?? 0, downloaded: r.downloaded ?? 0 }) })
    setRunning(null); void load()
  }
  const fmt = (d: string | null) => (d ? new Date(d).toLocaleString(i18n.language) : '—')
  return (
    <div className="space-y-5">
      {!isAdmin && <p className="text-sm text-ink-soft">{t('reg.adminOnly')}</p>}
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-thread-dark' : 'text-red-700'}`}>{msg.text}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {rows.map((s) => (
          <div key={s.id} className="card space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div><p className="font-semibold">{s.name}</p><a className="text-xs text-ink-soft underline" href={s.base_url} target="_blank" rel="noreferrer">{s.base_url}</a></div>
              <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={s.is_active} disabled={!isAdmin} onChange={() => void save(s, { is_active: !s.is_active })} />{t('reg.active')}</label>
            </div>
            <dl className="grid grid-cols-2 gap-x-3 text-xs">
              <dt className="text-ink-soft">{t('reg.lastCheck')}</dt><dd>{fmt(s.last_checked_at)}</dd>
              <dt className="text-ink-soft">{t('reg.lastSuccess')}</dt><dd>{fmt(s.last_success_at)}</dd>
              <dt className="text-ink-soft">{t('reg.failures')}</dt><dd className={s.consecutive_failures ? 'text-red-700' : ''}>{s.consecutive_failures}</dd>
            </dl>
            {s.consecutive_failures > 0 && s.last_error && <p className="rounded bg-red-50 p-2 text-xs text-red-800">{t('reg.lastError')} : {s.last_error}</p>}
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-xs">{t('reg.hours')}<input className="input w-36" value={hours[s.id] ?? ''} disabled={!isAdmin} title={t('reg.hoursHint')} onChange={(e) => setHours({ ...hours, [s.id]: e.target.value })} /></label>
              {isAdmin && <button type="button" className="btn-ghost" onClick={() => void saveHours(s)}>{t('reg.save')}</button>}
              <span className="text-xs text-ink-soft">{t('reg.perDay')} : {s.checks_per_day}</span>
            </div>
            {canRun && <button type="button" className="btn-primary" disabled={running !== null} onClick={() => void run(s)}>{s.consecutive_failures ? t('reg.retry') : t('reg.runNow')}</button>}
          </div>
        ))}
      </div>
      <h2 className="text-lg font-semibold">{t('reg.logs')}</h2>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-loom text-ink-soft"><tr>
            <th className="p-2 text-start">{t('reg.source')}</th><th className="p-2 text-start">{t('reg.date')}</th><th className="p-2 text-start">{t('reg.status')}</th>
            <th className="p-2 text-start">{t('reg.counts')}</th><th className="p-2 text-start">{t('reg.duration')}</th>
          </tr></thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id} className="border-t border-warp align-top">
                <td className="p-2">{l.reg_sources?.name}</td><td className="p-2 text-xs">{fmt(l.started_at)}</td>
                <td className={`p-2 ${l.status === 'echec' ? 'text-red-700' : ''}`}>{t(`reg.logSt.${l.status}`, l.status)}{l.errors?.length ? <p className="max-w-xs text-xs">{l.errors.slice(0, 2).join(' · ')}</p> : null}</td>
                <td className="p-2">{l.documents_found} / {l.documents_new} / {l.documents_downloaded} / {l.documents_processed}</td>
                <td className="p-2 text-xs">{l.duration_ms ? `${Math.round(l.duration_ms / 1000)} s` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

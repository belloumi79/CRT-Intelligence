import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'

interface Source {
  id: string; name: string; kind: string; api: string | null; url: string; query: string | null
  reliability: number; check_interval_minutes: number; active: boolean; terms_notes: string | null
  last_checked_at: string | null; last_status: string | null
}
const KINDS = ['rss', 'api', 'website', 'manual'] as const
const APIS = ['', 'crossref', 'openalex', 'doaj', 'europepmc', 'arxiv', 'espacenet', 'other'] as const
const EMPTY = { name: '', kind: 'rss', api: '', url: '', query: '', reliability: 3, check_interval_minutes: 1440, terms_notes: '' }

export function isValidSourceUrl(url: string): boolean {
  try { const u = new URL(url); return u.protocol === 'https:' || u.protocol === 'http:' } catch { return false }
}

export default function Sources() {
  const { t, i18n } = useTranslation()
  const [rows, setRows] = useState<Source[]>([])
  const [form, setForm] = useState(EMPTY)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [jobs, setJobs] = useState<{ id: string; status: string; trigger: string; created_at: string; items_found: number; items_new: number; items_duplicate: number; error: string | null; sources: { name: string } | null }[]>([])

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('sources').select('*').order('created_at')
    if (error) setMsg({ ok: false, text: error.message }); else setRows(data as Source[])
    const { data: j } = await supabase.from('collection_jobs')
      .select('id,status,trigger,created_at,items_found,items_new,items_duplicate,error,sources(name)')
      .order('created_at', { ascending: false }).limit(15)
    setJobs((j ?? []) as unknown as typeof jobs)
  }, [])
  useEffect(() => { void load() }, [load])

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!isValidSourceUrl(form.url)) { setMsg({ ok: false, text: t('adminx.url') }); return }
    const { error } = await supabase.from('sources').insert({ ...form, api: form.api || null, query: form.query || null, terms_notes: form.terms_notes || null })
    setMsg(error ? { ok: false, text: error.message } : null)
    if (!error) { setForm(EMPTY); void load() }
  }
  async function toggle(s: Source) {
    const { error } = await supabase.from('sources').update({ active: !s.active }).eq('id', s.id)
    if (error) setMsg({ ok: false, text: error.message }); void load()
  }
  async function collect(s: Source) {
    const { error } = await supabase.from('collection_jobs').insert({ source_id: s.id, trigger: 'manual' })
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('adminx.collectQueued') })
    void load()
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t('adminx.sources')}</h1>
      <form onSubmit={add} className="card grid gap-3 md:grid-cols-3">
        <input className="input" placeholder={t('adminx.name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} aria-label={t('adminx.kind')}>
          {KINDS.map((k) => <option key={k}>{k}</option>)}
        </select>
        <select className="input" value={form.api} onChange={(e) => setForm({ ...form, api: e.target.value })} aria-label={t('adminx.api')}>
          {APIS.map((a) => <option key={a} value={a}>{a || `${t('adminx.api')} : —`}</option>)}
        </select>
        <input className="input md:col-span-2" placeholder={t('adminx.url')} value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} required />
        <input className="input" placeholder={t('adminx.query')} value={form.query} onChange={(e) => setForm({ ...form, query: e.target.value })} />
        <label className="text-sm">{t('adminx.reliability')}<input className="input" type="number" min={1} max={5} value={form.reliability} onChange={(e) => setForm({ ...form, reliability: Number(e.target.value) })} /></label>
        <label className="text-sm">{t('adminx.interval')}<input className="input" type="number" min={60} step={60} value={form.check_interval_minutes} onChange={(e) => setForm({ ...form, check_interval_minutes: Number(e.target.value) })} /></label>
        <input className="input self-end" placeholder={t('adminx.terms')} value={form.terms_notes} onChange={(e) => setForm({ ...form, terms_notes: e.target.value })} />
        <button className="btn-primary md:col-start-3" type="submit">{t('adminx.add')}</button>
      </form>
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-thread-dark' : 'text-red-700'}`}>{msg.text}</p>}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-loom text-ink-soft"><tr>
            <th className="p-3 text-start">{t('adminx.name')}</th><th className="p-3 text-start">{t('adminx.kind')}</th>
            <th className="p-3 text-start">{t('adminx.lastCheck')}</th><th className="p-3 text-start">{t('adminx.active')}</th><th className="p-3" />
          </tr></thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} className="border-t border-warp">
                <td className="p-3"><p className="font-medium">{s.name}</p><p className="max-w-xs truncate text-xs text-ink-soft">{s.url}</p></td>
                <td className="p-3">{s.kind}{s.api ? ` · ${s.api}` : ''}</td>
                <td className="p-3 text-xs">{s.last_checked_at ? `${new Date(s.last_checked_at).toLocaleString(i18n.language)} · ${s.last_status ?? ''}` : t('adminx.never')}</td>
                <td className="p-3"><input type="checkbox" checked={s.active} onChange={() => void toggle(s)} aria-label={t('adminx.active')} /></td>
                <td className="p-3 text-end"><button type="button" className="btn-ghost" onClick={() => void collect(s)} disabled={!s.active}>{t('adminx.collect')}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 className="text-xl font-semibold">{t('adminx.jobs')}</h2>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-loom text-ink-soft"><tr>
            <th className="p-3 text-start">{t('adminx.name')}</th><th className="p-3 text-start">{t('adminx.status')}</th>
            <th className="p-3 text-start">{t('adminx.jobCounts')}</th><th className="p-3 text-start">{t('adminx.lastCheck')}</th>
          </tr></thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.id} className="border-t border-warp">
                <td className="p-3">{j.sources?.name ?? '—'} <span className="text-xs text-ink-soft">({j.trigger})</span></td>
                <td className={`p-3 ${j.status === 'failed' ? 'text-red-700' : ''}`}>{j.status}{j.error ? ` · ${j.error}` : ''}</td>
                <td className="p-3">{j.items_found} / {j.items_new} / {j.items_duplicate}</td>
                <td className="p-3 text-xs">{new Date(j.created_at).toLocaleString(i18n.language)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

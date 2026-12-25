// Rédaction : radar technologique et publications, avec circuit de validation humaine.
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import { can } from '../../lib/roles'
import { localizedName, useCategories } from '../../lib/useCategories'
import { PUB_KINDS, RINGS, nextStatuses } from '../../lib/editorial'

interface Tech { id: string; name: string; description: string | null; category_id: string | null; trl: number | null; ring: string | null; rationale: string | null; status: string; is_demo: boolean }
interface Pub { id: string; kind: string; title: string; summary: string | null; body: string | null; language: string; status: string; is_demo: boolean; published_at: string | null }
const ET = { name: '', description: '', category_id: '', trl: '', ring: '', rationale: '' }
const EP = { kind: 'bulletin', title: '', summary: '', body: '', language: 'fr' }

function Status({ s }: { s: string }) {
  const { t } = useTranslation()
  return <span className={`rounded-full px-2 text-xs ${s === 'publie' ? 'bg-thread/30' : s === 'relecture' ? 'bg-signal/20' : 'bg-warp'}`}>{t(`edi.st.${s}`)}</span>
}

export default function Editorial() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'publications' ? 'publications' : 'radar'
  return (
    <div className="space-y-5">
      <div><h1 className="text-2xl font-bold">{t('edi.title')}</h1><p className="mt-1 text-sm text-ink-soft">{t('edi.hint')}</p></div>
      <div className="flex gap-1">{(['radar', 'publications'] as const).map((k) => (
        <button key={k} type="button" onClick={() => setParams({ tab: k })} className={`rounded-full px-3 py-1 text-sm ${k === tab ? 'bg-ink text-white' : 'border border-warp bg-white'}`}>{t(`edi.tabs.${k}`)}</button>
      ))}</div>
      {tab === 'radar' ? <RadarTab /> : <PubTab />}
    </div>
  )
}

function RadarTab() {
  const { t, i18n } = useTranslation()
  const { roles } = useAuth()
  const canPublish = roles.some((r) => ['admin', 'expert', 'direction'].includes(r))
  const { data: cats } = useCategories()
  const [rows, setRows] = useState<Tech[]>([])
  const [form, setForm] = useState(ET)
  const [editId, setEditId] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('technologies').select('id,name,description,category_id,trl,ring,rationale,status,is_demo').order('updated_at', { ascending: false })
    if (error) setMsg({ ok: false, text: error.message }); setRows((data ?? []) as Tech[])
  }, [])
  useEffect(() => { void load() }, [load])
  async function save(e: FormEvent) {
    e.preventDefault()
    const payload = { name: form.name.trim(), description: form.description.trim() || null, category_id: form.category_id || null, trl: form.trl ? Number(form.trl) : null, ring: form.ring || null, rationale: form.rationale.trim() || null }
    const { error } = editId ? await supabase.from('technologies').update(payload).eq('id', editId) : await supabase.from('technologies').insert(payload)
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('edi.saved') })
    if (!error) { setForm(ET); setEditId(null); void load() }
  }
  async function setStatus(x: Tech, status: string) {
    if (status === 'publie' && !x.ring) { setMsg({ ok: false, text: t('edi.needRing') }); return }
    const { error } = await supabase.from('technologies').update({ status }).eq('id', x.id)
    setMsg(error ? { ok: false, text: error.message } : null); void load()
  }
  return (
    <div className="space-y-4">
      <form onSubmit={save} className="card grid gap-3 md:grid-cols-4">
        <input className="input md:col-span-2" required minLength={2} placeholder={t('edi.techName')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <select className="input" value={form.ring} onChange={(e) => setForm({ ...form, ring: e.target.value })} aria-label={t('edi.ring')}>
          <option value="">{t('edi.ring')} : —</option>{RINGS.map((r) => <option key={r} value={r}>{t(`edi.rings.${r}`)}</option>)}
        </select>
        <input className="input" type="number" min={1} max={9} placeholder="TRL (1-9)" value={form.trl} onChange={(e) => setForm({ ...form, trl: e.target.value })} />
        <select className="input" value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} aria-label={t('edi.domain')}>
          <option value="">{t('edi.domain')} : —</option>{cats.filter((c) => c.status === 'active').map((c) => <option key={c.id} value={c.id}>{localizedName(c, i18n.language)}</option>)}
        </select>
        <input className="input md:col-span-3" placeholder={t('edi.description')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <textarea className="input md:col-span-3" rows={2} placeholder={t('edi.rationale')} value={form.rationale} onChange={(e) => setForm({ ...form, rationale: e.target.value })} />
        <div className="flex gap-2"><button className="btn-primary" type="submit">{editId ? t('edi.update') : t('edi.add')}</button>{editId && <button type="button" className="btn-ghost" onClick={() => { setEditId(null); setForm(ET) }}>{t('crm.cancel')}</button>}</div>
      </form>
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-thread-dark' : 'text-red-700'}`}>{msg.text}</p>}
      {rows.length === 0 ? <p className="card text-ink-soft">{t('edi.noTech')}</p> : (
        <ul className="space-y-2">{rows.map((x) => (
          <li key={x.id} className="card flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-medium">{x.name} <Status s={x.status} /> {x.is_demo && <span className="rounded bg-signal/20 px-1 text-xs">{t('adminx.demo')}</span>}</p>
              <p className="text-xs text-ink-soft">{x.ring ? t(`edi.rings.${x.ring}`) : t('edi.unclassified')}{x.trl ? ` · TRL ${x.trl}` : ''}</p>
              {x.rationale && <p className="text-sm">{x.rationale}</p>}
            </div>
            <div className="flex gap-1">
              <button type="button" className="btn-ghost text-xs" onClick={() => { setEditId(x.id); setForm({ name: x.name, description: x.description ?? '', category_id: x.category_id ?? '', trl: x.trl ? String(x.trl) : '', ring: x.ring ?? '', rationale: x.rationale ?? '' }) }}>{t('crm.edit')}</button>
              {nextStatuses(x.status, canPublish).map((s) => <button key={s} type="button" className="btn-ghost text-xs" onClick={() => void setStatus(x, s)}>→ {t(`edi.st.${s}`)}</button>)}
            </div>
          </li>
        ))}</ul>
      )}
    </div>
  )
}

function PubTab() {
  const { t, i18n } = useTranslation()
  const { roles } = useAuth()
  const canPublish = can(roles, 'dashboard.read')   // direction et administrateurs
  const [rows, setRows] = useState<Pub[]>([])
  const [form, setForm] = useState(EP)
  const [editId, setEditId] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('publications').select('id,kind,title,summary,body,language,status,is_demo,published_at').order('updated_at', { ascending: false })
    if (error) setMsg({ ok: false, text: error.message }); setRows((data ?? []) as Pub[])
  }, [])
  useEffect(() => { void load() }, [load])
  async function save(e: FormEvent) {
    e.preventDefault()
    const payload = { kind: form.kind, title: form.title.trim(), summary: form.summary.trim() || null, body: form.body.trim() || null, language: form.language }
    const { error } = editId ? await supabase.from('publications').update(payload).eq('id', editId) : await supabase.from('publications').insert(payload)
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('edi.saved') })
    if (!error) { setForm(EP); setEditId(null); void load() }
  }
  async function setStatus(p: Pub, status: string) {
    if (status === 'publie' && !window.confirm(t('edi.confirmPublish'))) return
    const { error } = await supabase.from('publications').update({ status }).eq('id', p.id)
    setMsg(error ? { ok: false, text: error.message } : null); void load()
  }
  return (
    <div className="space-y-4">
      <form onSubmit={save} className="card grid gap-3 md:grid-cols-4">
        <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} aria-label={t('edi.kind')}>{PUB_KINDS.map((k) => <option key={k} value={k}>{t(`edi.kinds.${k}`)}</option>)}</select>
        <input className="input md:col-span-2" required minLength={3} placeholder={t('edi.pubTitle')} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <select className="input" value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })} aria-label={t('account.language')}>{['fr', 'en', 'ar'].map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}</select>
        <textarea className="input md:col-span-4" rows={2} placeholder={t('edi.summary')} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
        <textarea className="input md:col-span-4" rows={8} placeholder={t('edi.body')} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        <div className="flex gap-2"><button className="btn-primary" type="submit">{editId ? t('edi.update') : t('edi.add')}</button>{editId && <button type="button" className="btn-ghost" onClick={() => { setEditId(null); setForm(EP) }}>{t('crm.cancel')}</button>}</div>
      </form>
      {!canPublish && <p className="text-sm text-ink-soft">{t('edi.publishRule')}</p>}
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-thread-dark' : 'text-red-700'}`}>{msg.text}</p>}
      {rows.length === 0 ? <p className="card text-ink-soft">{t('edi.noPub')}</p> : (
        <ul className="space-y-2">{rows.map((p) => (
          <li key={p.id} className="card flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-medium">{p.title} <Status s={p.status} /></p>
              <p className="text-xs text-ink-soft">{t(`edi.kinds.${p.kind}`)} · {p.language.toUpperCase()}{p.published_at ? ` · ${new Date(p.published_at).toLocaleDateString(i18n.language)}` : ''}</p>
              {p.summary && <p className="text-sm">{p.summary}</p>}
            </div>
            <div className="flex gap-1">
              {p.status !== 'publie' && <button type="button" className="btn-ghost text-xs" onClick={() => { setEditId(p.id); setForm({ kind: p.kind, title: p.title, summary: p.summary ?? '', body: p.body ?? '', language: p.language }) }}>{t('crm.edit')}</button>}
              {nextStatuses(p.status, canPublish).map((s) => <button key={s} type="button" className="btn-ghost text-xs" onClick={() => void setStatus(p, s)}>→ {t(`edi.st.${s}`)}</button>)}
            </div>
          </li>
        ))}</ul>
      )}
    </div>
  )
}

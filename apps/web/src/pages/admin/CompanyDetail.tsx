// Fiche entreprise (équipe CRT) : informations, opportunités, interactions, demandes, prestations.
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import { can } from '../../lib/roles'
import { INTERACTION_KINDS, SIZES, normalizeWebsite } from '../../lib/crm'
import { formatTnd } from '../../lib/deliveries'

interface Company { id: string; name: string; tax_id: string | null; governorate: string | null; city: string | null; website: string | null; size_band: string | null; export_share: number | null; description: string | null; status: string; is_demo: boolean; created_at: string }
interface Interaction { id: string; kind: string; occurred_at: string; summary: string; next_step: string | null; next_step_on: string | null; opportunity_id: string | null }
interface Opp { id: string; title: string; stage: string; estimated_value: number | null }
interface Req { id: string; subject: string; status: string; created_at: string }
interface Dlv { id: string; title: string; category: string; status: string; start_date: string }

export default function CompanyDetail() {
  const { id = '' } = useParams()
  const { t, i18n } = useTranslation()
  const { roles } = useAuth()
  const canWrite = can(roles, 'companies.manage')
  const [c, setC] = useState<Company | null>(null)
  const [edit, setEdit] = useState<Company | null>(null)
  const [ints, setInts] = useState<Interaction[]>([])
  const [opps, setOpps] = useState<Opp[]>([])
  const [reqs, setReqs] = useState<Req[]>([])
  const [dlvs, setDlvs] = useState<Dlv[]>([])
  const [form, setForm] = useState({ kind: 'appel', summary: '', next_step: '', next_step_on: '', opportunity_id: '' })
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    const [a, b, o, r, d] = await Promise.all([
      supabase.from('companies').select('id,name,tax_id,governorate,city,website,size_band,export_share,description,status,is_demo,created_at').eq('id', id).maybeSingle(),
      supabase.from('crm_interactions').select('id,kind,occurred_at,summary,next_step,next_step_on,opportunity_id').eq('company_id', id).order('occurred_at', { ascending: false }),
      supabase.from('crm_opportunities').select('id,title,stage,estimated_value').eq('company_id', id).order('updated_at', { ascending: false }),
      supabase.from('service_requests').select('id,subject,status,created_at').eq('company_id', id).order('created_at', { ascending: false }),
      supabase.from('service_deliveries').select('id,title,category,status,start_date').eq('company_id', id).order('start_date', { ascending: false }),
    ])
    if (a.error) setMsg({ ok: false, text: a.error.message })
    setC(a.data as Company | null); setInts((b.data ?? []) as Interaction[]); setOpps((o.data ?? []) as Opp[])
    setReqs((r.data ?? []) as Req[]); setDlvs((d.data ?? []) as Dlv[])
  }, [id])
  useEffect(() => { void load() }, [load])

  async function addInteraction(e: FormEvent) {
    e.preventDefault()
    const { data: u } = await supabase.auth.getUser()
    const { error } = await supabase.from('crm_interactions').insert({
      company_id: id, kind: form.kind, summary: form.summary.trim(), next_step: form.next_step.trim() || null,
      next_step_on: form.next_step_on || null, opportunity_id: form.opportunity_id || null, author_id: u.user?.id,
    })
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('crm.saved') })
    if (!error) { setForm({ kind: form.kind, summary: '', next_step: '', next_step_on: '', opportunity_id: '' }); void load() }
  }
  async function save(e: FormEvent) {
    e.preventDefault(); if (!edit) return
    const website = edit.website ? normalizeWebsite(edit.website) : null
    if (edit.website && !website) { setMsg({ ok: false, text: t('crm.badWebsite') }); return }
    const { error } = await supabase.from('companies').update({
      name: edit.name.trim(), tax_id: edit.tax_id?.trim() || null, governorate: edit.governorate?.trim() || null, city: edit.city?.trim() || null,
      website, size_band: edit.size_band || null, export_share: edit.export_share, description: edit.description?.trim() || null, status: edit.status,
    }).eq('id', id)
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('crm.saved') })
    if (!error) { setEdit(null); void load() }
  }

  if (!c) return <p className="text-ink-soft">{msg?.text ?? t('common.loading')}</p>
  const L = (d: string) => new Date(d).toLocaleDateString(i18n.language)
  return (
    <div className="space-y-5">
      <Link to="/admin/entreprises" className="text-sm underline">← {t('adminx.companies')}</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{c.name} {c.is_demo && <span className="rounded bg-signal/20 px-1 text-xs">{t('adminx.demo')}</span>}</h1>
          <p className="text-sm text-ink-soft">{[c.city, c.governorate].filter(Boolean).join(', ')} · {t(`crm.cstatus.${c.status}`)} · {c.size_band ?? '—'}</p>
          {c.website && <a href={c.website} target="_blank" rel="noopener noreferrer" className="text-sm underline">{c.website}</a>}
          {c.description && <p className="mt-2 max-w-2xl text-sm">{c.description}</p>}
        </div>
        {canWrite && !edit && <button type="button" className="btn-ghost" onClick={() => setEdit(c)}>{t('crm.edit')}</button>}
      </div>
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-thread-dark' : 'text-red-700'}`}>{msg.text}</p>}

      {edit && (
        <form onSubmit={save} className="card grid gap-3 md:grid-cols-3">
          <input className="input" required value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} aria-label={t('adminx.name')} />
          <input className="input" placeholder={t('crm.taxId')} value={edit.tax_id ?? ''} onChange={(e) => setEdit({ ...edit, tax_id: e.target.value })} />
          <select className="input" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })} aria-label={t('adminx.status')}>
            {['prospect', 'active', 'inactive'].map((s) => <option key={s} value={s}>{t(`crm.cstatus.${s}`)}</option>)}
          </select>
          <input className="input" placeholder={t('adminx.governorate')} value={edit.governorate ?? ''} onChange={(e) => setEdit({ ...edit, governorate: e.target.value })} />
          <input className="input" placeholder={t('adminx.city')} value={edit.city ?? ''} onChange={(e) => setEdit({ ...edit, city: e.target.value })} />
          <input className="input" placeholder={t('adminx.website')} value={edit.website ?? ''} onChange={(e) => setEdit({ ...edit, website: e.target.value })} />
          <select className="input" value={edit.size_band ?? ''} onChange={(e) => setEdit({ ...edit, size_band: e.target.value })} aria-label={t('adminx.size')}>
            <option value="">{t('adminx.size')} : —</option>{SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <input className="input" type="number" min={0} max={100} placeholder={t('crm.exportShare')} value={edit.export_share ?? ''} onChange={(e) => setEdit({ ...edit, export_share: e.target.value === '' ? null : Number(e.target.value) })} />
          <textarea className="input md:col-span-3" rows={2} placeholder={t('crm.description')} value={edit.description ?? ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
          <div className="flex gap-2"><button className="btn-primary" type="submit">{t('crm.save')}</button><button type="button" className="btn-ghost" onClick={() => setEdit(null)}>{t('crm.cancel')}</button></div>
        </form>
      )}

      <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{t('crm.history')}</h2>
          <form onSubmit={addInteraction} className="card grid gap-2 md:grid-cols-4">
            <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} aria-label={t('crm.kind')}>
              {INTERACTION_KINDS.map((k) => <option key={k} value={k}>{t(`crm.ik.${k}`)}</option>)}
            </select>
            <select className="input md:col-span-3" value={form.opportunity_id} onChange={(e) => setForm({ ...form, opportunity_id: e.target.value })} aria-label={t('crm.opportunity')}>
              <option value="">{t('crm.opportunity')} : —</option>{opps.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
            </select>
            <textarea className="input md:col-span-4" rows={2} required minLength={3} placeholder={t('crm.summary')} value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} />
            <input className="input md:col-span-2" placeholder={t('crm.nextStep')} value={form.next_step} onChange={(e) => setForm({ ...form, next_step: e.target.value })} />
            <input className="input" type="date" value={form.next_step_on} onChange={(e) => setForm({ ...form, next_step_on: e.target.value })} aria-label={t('crm.nextStepOn')} />
            <button className="btn-primary" type="submit">{t('crm.addInteraction')}</button>
          </form>
          {ints.length === 0 ? <p className="card text-ink-soft">{t('crm.noInteractions')}</p> : (
            <ol className="space-y-2">
              {ints.map((i) => (
                <li key={i.id} className="card">
                  <p className="text-xs text-ink-soft">{t(`crm.ik.${i.kind}`)} · {new Date(i.occurred_at).toLocaleString(i18n.language)}{i.opportunity_id ? ` · ${opps.find((o) => o.id === i.opportunity_id)?.title ?? ''}` : ''}</p>
                  <p className="mt-1 whitespace-pre-line text-sm">{i.summary}</p>
                  {i.next_step && <p className="mt-1 text-sm text-thread-dark">→ {i.next_step}{i.next_step_on ? ` (${L(i.next_step_on)})` : ''}</p>}
                </li>
              ))}
            </ol>
          )}
        </section>
        <aside className="space-y-4">
          <div className="card">
            <h2 className="mb-2 font-semibold"><Link to="/admin/crm" className="underline">{t('crm.opportunities')}</Link></h2>
            {opps.length === 0 ? <p className="text-sm text-ink-soft">—</p> : <ul className="space-y-1 text-sm">{opps.map((o) => <li key={o.id}>{o.title} · <span className="text-ink-soft">{t(`crm.stage.${o.stage}`)}</span>{o.estimated_value != null && ` · ${formatTnd(o.estimated_value, i18n.language)}`}</li>)}</ul>}
          </div>
          <div className="card">
            <h2 className="mb-2 font-semibold"><Link to="/admin/demandes" className="underline">{t('crm.requests')}</Link></h2>
            {reqs.length === 0 ? <p className="text-sm text-ink-soft">—</p> : <ul className="space-y-1 text-sm">{reqs.map((r) => <li key={r.id}>{r.subject} · <span className="text-ink-soft">{t(`crm.rs.${r.status}`)} · {L(r.created_at)}</span></li>)}</ul>}
          </div>
          <div className="card">
            <h2 className="mb-2 font-semibold"><Link to="/admin/prestations" className="underline">{t('dlv.tabs.deliveries')}</Link></h2>
            {dlvs.length === 0 ? <p className="text-sm text-ink-soft">—</p> : <ul className="space-y-1 text-sm">{dlvs.map((d) => <li key={d.id}>{d.title} · <span className="text-ink-soft">{t(`dlv.cat.${d.category}`)} · {t(`dlv.st.${d.status}`)} · {L(d.start_date)}</span></li>)}</ul>}
          </div>
        </aside>
      </div>
    </div>
  )
}

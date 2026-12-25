// Espace industriel : inscription de l'entreprise, profil, demandes et suivi, prestations, notifications.
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { PageHeader } from '../components/EmptyState'
import { SIZES, normalizeWebsite } from '../lib/crm'

interface Company { id: string; name: string; governorate: string | null; city: string | null; website: string | null; size_band: string | null; description: string | null; status: string }
interface Req { id: string; subject: string; message: string; status: string; response: string | null; created_at: string; updated_at: string; services: { title_fr: string } | null }
interface Dlv { id: string; title: string; category: string; status: string; start_date: string; end_date: string | null }
interface Notif { id: string; title: string; body: string | null; read_at: string | null; created_at: string }
const EMPTY_C = { name: '', governorate: '', city: '', website: '', size_band: '', description: '' }

export default function CompanySpace() {
  const { t, i18n } = useTranslation()
  const { session } = useAuth()
  const uid = session?.user.id
  const [loading, setLoading] = useState(true)
  const [company, setCompany] = useState<Company | null>(null)
  const [isOwner, setIsOwner] = useState(false)
  const [reqs, setReqs] = useState<Req[]>([])
  const [dlvs, setDlvs] = useState<Dlv[]>([])
  const [notifs, setNotifs] = useState<Notif[]>([])
  const [services, setServices] = useState<{ id: string; title_fr: string }[]>([])
  const [reg, setReg] = useState(EMPTY_C)
  const [edit, setEdit] = useState<Company | null>(null)
  const [req, setReq] = useState({ subject: '', message: '', service_id: '' })
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    if (!uid) return
    setLoading(true)
    const { data: m } = await supabase.from('company_members').select('company_id,member_role').eq('user_id', uid).limit(1).maybeSingle()
    if (!m) { setCompany(null); setLoading(false); return }
    setIsOwner(m.member_role === 'owner')
    const [c, r, d, n, s] = await Promise.all([
      supabase.from('companies').select('id,name,governorate,city,website,size_band,description,status').eq('id', m.company_id).single(),
      supabase.from('service_requests').select('id,subject,message,status,response,created_at,updated_at,services(title_fr)').eq('company_id', m.company_id).order('created_at', { ascending: false }),
      supabase.from('service_deliveries').select('id,title,category,status,start_date,end_date').eq('company_id', m.company_id).order('start_date', { ascending: false }),
      supabase.from('notifications').select('id,title,body,read_at,created_at').eq('user_id', uid).order('created_at', { ascending: false }).limit(20),
      supabase.from('services').select('id,title_fr').eq('status', 'actif').order('title_fr'),
    ])
    setCompany(c.data as Company); setReqs((r.data ?? []) as unknown as Req[]); setDlvs((d.data ?? []) as Dlv[])
    setNotifs((n.data ?? []) as Notif[]); setServices(s.data ?? []); setLoading(false)
  }, [uid])
  useEffect(() => { void load() }, [load])

  async function register(e: FormEvent) {
    e.preventDefault()
    const website = normalizeWebsite(reg.website)
    if (reg.website.trim() && !website) { setMsg({ ok: false, text: t('crm.badWebsite') }); return }
    const { error } = await supabase.rpc('register_my_company', {
      p_name: reg.name, p_governorate: reg.governorate || null, p_city: reg.city || null,
      p_website: website, p_size_band: reg.size_band || null, p_description: reg.description || null,
    })
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('space.registered') })
    if (!error) void load()
  }
  async function saveProfile(e: FormEvent) {
    e.preventDefault(); if (!edit) return
    const website = edit.website ? normalizeWebsite(edit.website) : null
    if (edit.website && !website) { setMsg({ ok: false, text: t('crm.badWebsite') }); return }
    const { error } = await supabase.from('companies').update({
      name: edit.name.trim(), governorate: edit.governorate?.trim() || null, city: edit.city?.trim() || null,
      website, size_band: edit.size_band || null, description: edit.description?.trim() || null,
    }).eq('id', edit.id)
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('crm.saved') })
    if (!error) { setEdit(null); void load() }
  }
  async function sendRequest(e: FormEvent) {
    e.preventDefault(); if (!company) return
    const { error } = await supabase.from('service_requests').insert({ company_id: company.id, subject: req.subject.trim(), message: req.message.trim(), service_id: req.service_id || null })
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('space.requestSent') })
    if (!error) { setReq({ subject: '', message: '', service_id: '' }); void load() }
  }
  async function markRead() {
    const ids = notifs.filter((n) => !n.read_at).map((n) => n.id)
    if (ids.length) await supabase.from('notifications').update({ read_at: new Date().toISOString() }).in('id', ids)
    void load()
  }

  const L = (d: string) => new Date(d).toLocaleDateString(i18n.language)
  const status = msg && <p role="status" className={`text-sm ${msg.ok ? 'text-thread-dark' : 'text-red-700'}`}>{msg.text}</p>
  if (loading) return <p className="p-8 text-ink-soft">{t('common.loading')}</p>

  if (!company) return (
    <>
      <PageHeader title={t('space.title')} />
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-10">
        <p className="text-ink-soft">{t('space.registerHint')}</p>
        <form onSubmit={register} className="card grid gap-3 md:grid-cols-2">
          <input className="input md:col-span-2" required minLength={2} placeholder={t('space.companyName')} value={reg.name} onChange={(e) => setReg({ ...reg, name: e.target.value })} />
          <input className="input" placeholder={t('adminx.governorate')} value={reg.governorate} onChange={(e) => setReg({ ...reg, governorate: e.target.value })} />
          <input className="input" placeholder={t('adminx.city')} value={reg.city} onChange={(e) => setReg({ ...reg, city: e.target.value })} />
          <input className="input" placeholder={t('adminx.website')} value={reg.website} onChange={(e) => setReg({ ...reg, website: e.target.value })} />
          <select className="input" value={reg.size_band} onChange={(e) => setReg({ ...reg, size_band: e.target.value })} aria-label={t('adminx.size')}>
            <option value="">{t('adminx.size')} : —</option>{SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <textarea className="input md:col-span-2" rows={3} placeholder={t('space.activity')} value={reg.description} onChange={(e) => setReg({ ...reg, description: e.target.value })} />
          <p className="text-xs text-ink-soft md:col-span-2">{t('space.consent')}</p>
          <button className="btn-primary md:col-span-2" type="submit">{t('space.register')}</button>
        </form>
        {status}
      </div>
    </>
  )

  const unread = notifs.filter((n) => !n.read_at).length
  return (
    <>
      <PageHeader title={company.name} />
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-6">
          {status}
          <section className="space-y-3">
            <h2 className="text-lg font-semibold">{t('space.newRequest')}</h2>
            <form onSubmit={sendRequest} className="card grid gap-3">
              <select className="input" value={req.service_id} onChange={(e) => setReq({ ...req, service_id: e.target.value })} aria-label={t('crm.service')}>
                <option value="">{services.length ? `${t('crm.service')} : —` : t('space.noCatalogue')}</option>
                {services.map((s) => <option key={s.id} value={s.id}>{s.title_fr}</option>)}
              </select>
              <input className="input" required minLength={3} placeholder={t('space.subject')} value={req.subject} onChange={(e) => setReq({ ...req, subject: e.target.value })} />
              <textarea className="input" rows={4} required minLength={6} placeholder={t('space.message')} value={req.message} onChange={(e) => setReq({ ...req, message: e.target.value })} />
              <button className="btn-primary justify-self-start" type="submit">{t('space.send')}</button>
            </form>
          </section>
          <section className="space-y-3">
            <h2 className="text-lg font-semibold">{t('space.myRequests')}</h2>
            {reqs.length === 0 ? <p className="card text-ink-soft">{t('space.noRequests')}</p> : (
              <ul className="space-y-2">{reqs.map((r) => (
                <li key={r.id} className="card">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">{r.subject}</p>
                    <span className={`rounded-full px-2 text-xs ${r.status === 'repondue' ? 'bg-thread/30' : r.status === 'close' ? 'bg-warp' : 'bg-signal/20'}`}>{t(`crm.rs.${r.status}`)}</span>
                  </div>
                  <p className="text-xs text-ink-soft">{L(r.created_at)}{r.services && ` · ${r.services.title_fr}`}</p>
                  <p className="mt-1 whitespace-pre-line text-sm">{r.message}</p>
                  {r.response && <p className="mt-2 rounded bg-loom p-2 text-sm"><strong>{t('space.crtResponse')} :</strong> {r.response}</p>}
                </li>
              ))}</ul>
            )}
          </section>
          <section className="space-y-3">
            <h2 className="text-lg font-semibold">{t('space.deliveries')}</h2>
            {dlvs.length === 0 ? <p className="card text-ink-soft">{t('space.noDeliveries')}</p> : (
              <ul className="card divide-y divide-warp p-0">{dlvs.map((d) => (
                <li key={d.id} className="p-3 text-sm"><span className="font-medium">{d.title}</span> <span className="text-ink-soft">· {t(`dlv.cat.${d.category}`)} · {t(`dlv.st.${d.status}`)} · {L(d.start_date)}{d.end_date ? ` → ${L(d.end_date)}` : ''}</span></li>
              ))}</ul>
            )}
          </section>
        </div>
        <aside className="space-y-4">
          <div className="card">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="font-semibold">{t('space.notifications')} {unread > 0 && <span className="rounded-full bg-signal px-2 text-xs">{unread}</span>}</h2>
              {unread > 0 && <button type="button" className="text-xs underline" onClick={() => void markRead()}>{t('space.markRead')}</button>}
            </div>
            {notifs.length === 0 ? <p className="text-sm text-ink-soft">—</p> : (
              <ul className="space-y-2 text-sm">{notifs.map((n) => (
                <li key={n.id} className={n.read_at ? 'text-ink-soft' : ''}><p className="font-medium">{n.title}</p>{n.body && <p className="text-xs">{n.body}</p>}<p className="text-xs text-ink-soft">{L(n.created_at)}</p></li>
              ))}</ul>
            )}
          </div>
          <div className="card space-y-1 text-sm">
            <h2 className="font-semibold">{t('space.profile')}</h2>
            {!edit ? (<>
              <p>{[company.city, company.governorate].filter(Boolean).join(', ') || '—'}</p>
              <p>{t('adminx.size')} : {company.size_band ?? '—'}</p>
              {company.website && <a className="underline" href={company.website} target="_blank" rel="noopener noreferrer">{company.website}</a>}
              {company.description && <p className="text-ink-soft">{company.description}</p>}
              {company.status === 'prospect' && <p className="text-xs text-ink-soft">{t('space.pendingQualification')}</p>}
              {isOwner && <button type="button" className="btn-ghost mt-2" onClick={() => setEdit(company)}>{t('crm.edit')}</button>}
            </>) : (
              <form onSubmit={saveProfile} className="grid gap-2">
                <input className="input" required value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} aria-label={t('space.companyName')} />
                <input className="input" placeholder={t('adminx.governorate')} value={edit.governorate ?? ''} onChange={(e) => setEdit({ ...edit, governorate: e.target.value })} />
                <input className="input" placeholder={t('adminx.city')} value={edit.city ?? ''} onChange={(e) => setEdit({ ...edit, city: e.target.value })} />
                <input className="input" placeholder={t('adminx.website')} value={edit.website ?? ''} onChange={(e) => setEdit({ ...edit, website: e.target.value })} />
                <select className="input" value={edit.size_band ?? ''} onChange={(e) => setEdit({ ...edit, size_band: e.target.value })} aria-label={t('adminx.size')}>
                  <option value="">{t('adminx.size')} : —</option>{SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <textarea className="input" rows={3} placeholder={t('space.activity')} value={edit.description ?? ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
                <div className="flex gap-2"><button className="btn-primary" type="submit">{t('crm.save')}</button><button type="button" className="btn-ghost" onClick={() => setEdit(null)}>{t('crm.cancel')}</button></div>
              </form>
            )}
          </div>
          <Link to="/compte" className="block text-sm underline">{t('nav.account')}</Link>
        </aside>
      </div>
    </>
  )
}

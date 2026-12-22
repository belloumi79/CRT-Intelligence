// P4 : prestations réalisées, heures-homme, statistiques par entreprise (extension du CRM).
// La RLS reste l'autorité : la facturation n'est lue que par admin, CRM et direction.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import { can } from '../../lib/roles'
import { CATEGORIES, PAYMENT, STATUSES, formatTnd, hoursByStaff, monthBounds, toCsv, ttc } from '../../lib/deliveries'

const TABS = ['deliveries', 'hours', 'stats', 'staff'] as const
type Tab = (typeof TABS)[number]
interface Option { id: string; name: string }
interface Staff { id: string; full_name: string; job_title: string | null; user_id: string | null; active: boolean }
interface Billing { amount_ht: number; vat_rate: number; invoice_ref: string | null; invoice_date: string | null; payment_status: string; paid_amount: number; paid_at: string | null }
interface Delivery {
  id: string; company_id: string; service_id: string | null; category: string; title: string; description: string | null
  start_date: string; end_date: string | null; status: string; lead_staff_id: string | null; participants: number | null; is_demo: boolean
  companies: { name: string } | null; delivery_billing: Billing | null
}
const today = () => new Date().toISOString().slice(0, 10)

function useLookups() {
  const [companies, setCompanies] = useState<Option[]>([])
  const [services, setServices] = useState<Option[]>([])
  const [staff, setStaff] = useState<Staff[]>([])
  const reload = useCallback(async () => {
    const [c, s, p] = await Promise.all([
      supabase.from('companies').select('id,name').order('name'),
      supabase.from('services').select('id,title_fr').order('title_fr'),
      supabase.from('staff_members').select('id,full_name,job_title,user_id,active').order('full_name'),
    ])
    setCompanies((c.data ?? []) as Option[])
    setServices(((s.data ?? []) as { id: string; title_fr: string }[]).map((x) => ({ id: x.id, name: x.title_fr })))
    setStaff((p.data ?? []) as Staff[])
  }, [])
  useEffect(() => { void reload() }, [reload])
  return { companies, services, staff, reload }
}

function download(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url)
}

export default function Deliveries() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const tab = (TABS as readonly string[]).includes(params.get('tab') ?? '') ? params.get('tab') as Tab : 'deliveries'
  const lookups = useLookups()
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t('dlv.title')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('dlv.subtitle')}</p>
      </div>
      <div className="flex flex-wrap gap-1" role="tablist">
        {TABS.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={k === tab} onClick={() => setParams({ tab: k })}
            className={`rounded-full px-3 py-1 text-sm ${k === tab ? 'bg-ink text-white' : 'border border-warp bg-white text-ink-soft'}`}>{t(`dlv.tabs.${k}`)}</button>
        ))}
      </div>
      {tab === 'deliveries' && <DeliveriesTab {...lookups} />}
      {tab === 'hours' && <HoursTab staff={lookups.staff} />}
      {tab === 'stats' && <StatsTab />}
      {tab === 'staff' && <StaffTab staff={lookups.staff} reload={lookups.reload} />}
    </div>
  )
}

// ---------------------------------------------------------------------
const EMPTY_D = { company_id: '', service_id: '', category: 'formation', title: '', description: '', start_date: today(), end_date: '', status: 'realisee', lead_staff_id: '', participants: '' }

function DeliveriesTab({ companies, services, staff }: { companies: Option[]; services: Option[]; staff: Staff[] }) {
  const { t, i18n } = useTranslation()
  const { roles } = useAuth()
  const canWrite = can(roles, 'billing.manage')
  const [rows, setRows] = useState<Delivery[]>([])
  const [f, setF] = useState({ company: '', category: '', status: '' })
  const [form, setForm] = useState(EMPTY_D)
  const [open, setOpen] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    const cols = `id,company_id,service_id,category,title,description,start_date,end_date,status,lead_staff_id,participants,is_demo,companies(name)${canWrite ? ',delivery_billing(*)' : ''}`
    let q = supabase.from('service_deliveries').select(cols)
    if (f.company) q = q.eq('company_id', f.company)
    if (f.category) q = q.eq('category', f.category)
    if (f.status) q = q.eq('status', f.status)
    const { data, error } = await q.order('start_date', { ascending: false }).limit(200)
    if (error) setMsg({ ok: false, text: error.message })
    setRows((data ?? []) as unknown as Delivery[])
  }, [f, canWrite])
  useEffect(() => { void load() }, [load])

  async function add(e: FormEvent) {
    e.preventDefault()
    const payload = {
      ...form, service_id: form.service_id || null, end_date: form.end_date || null, description: form.description.trim() || null,
      lead_staff_id: form.lead_staff_id || null, participants: form.participants ? Number(form.participants) : null,
    }
    const { error } = await supabase.from('service_deliveries').insert(payload)
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('dlv.saved') })
    if (!error) { setForm({ ...EMPTY_D, company_id: form.company_id }); void load() }
  }
  async function setStatus(d: Delivery, status: string) {
    const { error } = await supabase.from('service_deliveries').update({ status }).eq('id', d.id)
    if (error) setMsg({ ok: false, text: error.message }); void load()
  }

  return (
    <div className="space-y-4">
      {canWrite && (
        <form onSubmit={add} className="card grid gap-3 md:grid-cols-4">
          <select className="input" required value={form.company_id} onChange={(e) => setForm({ ...form, company_id: e.target.value })} aria-label={t('dlv.company')}>
            <option value="">{t('dlv.company')} : {t('dlv.choose')}</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} aria-label={t('dlv.category')}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{t(`dlv.cat.${c}`)}</option>)}
          </select>
          <input className="input md:col-span-2" required minLength={3} placeholder={t('dlv.title')} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <select className="input" value={form.service_id} onChange={(e) => setForm({ ...form, service_id: e.target.value })} aria-label={t('dlv.service')}>
            <option value="">{t('dlv.service')} : —</option>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <label className="text-xs">{t('dlv.start')}<input className="input" type="date" required value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} /></label>
          <label className="text-xs">{t('dlv.end')}<input className="input" type="date" min={form.start_date} value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} /></label>
          <select className="input self-end" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} aria-label={t('dlv.status')}>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`dlv.st.${s}`)}</option>)}
          </select>
          <select className="input" value={form.lead_staff_id} onChange={(e) => setForm({ ...form, lead_staff_id: e.target.value })} aria-label={t('dlv.lead')}>
            <option value="">{t('dlv.lead')} : —</option>{staff.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
          </select>
          {form.category === 'formation' && <input className="input" type="number" min={0} placeholder={t('dlv.participants')} value={form.participants} onChange={(e) => setForm({ ...form, participants: e.target.value })} />}
          <input className="input md:col-span-2" placeholder={t('dlv.description')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <button className="btn-primary" type="submit">{t('dlv.add')}</button>
        </form>
      )}
      {!canWrite && <p className="text-sm text-ink-soft">{t('dlv.billingHidden')}</p>}
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-thread-dark' : 'text-red-700'}`}>{msg.text}</p>}
      <div className="flex flex-wrap gap-2">
        <select className="input w-auto" value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} aria-label={t('dlv.company')}>
          <option value="">{t('dlv.allCompanies')}</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="input w-auto" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} aria-label={t('dlv.category')}>
          <option value="">{t('dlv.allCategories')}</option>{CATEGORIES.map((c) => <option key={c} value={c}>{t(`dlv.cat.${c}`)}</option>)}
        </select>
        <select className="input w-auto" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} aria-label={t('dlv.status')}>
          <option value="">{t('dlv.allStatuses')}</option>{STATUSES.map((s) => <option key={s} value={s}>{t(`dlv.st.${s}`)}</option>)}
        </select>
      </div>
      {rows.length === 0 ? <p className="card text-ink-soft">{t('dlv.empty')}</p> : (
        <ul className="space-y-2">
          {rows.map((d) => (
            <li key={d.id} className="card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                    <span className="rounded bg-loom px-1.5 font-medium text-ink">{t(`dlv.cat.${d.category}`)}</span>
                    <span>{d.companies?.name}</span>
                    <span>{new Date(d.start_date).toLocaleDateString(i18n.language)}{d.end_date ? ` → ${new Date(d.end_date).toLocaleDateString(i18n.language)}` : ''}</span>
                    {d.is_demo && <span className="rounded bg-signal/20 px-1">{t('adminx.demo')}</span>}
                  </div>
                  <p className="mt-1 font-medium">{d.title}</p>
                  {d.description && <p className="text-sm text-ink-soft">{d.description}</p>}
                </div>
                <div className="flex items-center gap-2">
                  {canWrite ? (
                    <select className="input w-auto py-1 text-sm" value={d.status} onChange={(e) => void setStatus(d, e.target.value)} aria-label={t('dlv.status')}>
                      {STATUSES.map((s) => <option key={s} value={s}>{t(`dlv.st.${s}`)}</option>)}
                    </select>
                  ) : <span className="text-sm">{t(`dlv.st.${d.status}`)}</span>}
                  {canWrite && <button type="button" className="btn-ghost" onClick={() => setOpen(open === d.id ? null : d.id)}>{t('dlv.billing')}</button>}
                </div>
              </div>
              {canWrite && d.delivery_billing && open !== d.id && (
                <p className="mt-2 text-xs text-ink-soft">{formatTnd(d.delivery_billing.amount_ht, i18n.language)} HT · {t(`dlv.pay.${d.delivery_billing.payment_status}`)}{d.delivery_billing.invoice_ref ? ` · ${d.delivery_billing.invoice_ref}` : ''}</p>
              )}
              {canWrite && open === d.id && <BillingForm delivery={d} onSaved={() => { setOpen(null); void load() }} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function BillingForm({ delivery, onSaved }: { delivery: Delivery; onSaved: () => void }) {
  const { t, i18n } = useTranslation()
  const b = delivery.delivery_billing
  const [form, setForm] = useState({
    amount_ht: String(b?.amount_ht ?? ''), vat_rate: String(b?.vat_rate ?? 19), invoice_ref: b?.invoice_ref ?? '', invoice_date: b?.invoice_date ?? '',
    payment_status: b?.payment_status ?? 'non_facture', paid_amount: String(b?.paid_amount ?? 0), paid_at: b?.paid_at ?? '',
  })
  const [err, setErr] = useState<string | null>(null)
  async function save(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('delivery_billing').upsert({
      delivery_id: delivery.id, amount_ht: Number(form.amount_ht || 0), vat_rate: Number(form.vat_rate), invoice_ref: form.invoice_ref.trim() || null,
      invoice_date: form.invoice_date || null, payment_status: form.payment_status, paid_amount: Number(form.paid_amount || 0), paid_at: form.paid_at || null,
    })
    setErr(error?.message ?? null); if (!error) onSaved()
  }
  return (
    <form onSubmit={save} className="mt-3 grid gap-2 rounded border border-warp bg-loom p-3 md:grid-cols-4">
      <label className="text-xs">{t('dlv.amount')}<input className="input" type="number" min={0} step="0.001" value={form.amount_ht} onChange={(e) => setForm({ ...form, amount_ht: e.target.value })} /></label>
      <label className="text-xs">{t('dlv.vat')}<input className="input" type="number" min={0} max={100} step="0.01" value={form.vat_rate} onChange={(e) => setForm({ ...form, vat_rate: e.target.value })} /></label>
      <p className="self-end text-sm">{t('dlv.ttc')} : {formatTnd(ttc(Number(form.amount_ht || 0), Number(form.vat_rate || 0)), i18n.language)}</p>
      <label className="text-xs">{t('dlv.payment')}<select className="input" value={form.payment_status} onChange={(e) => setForm({ ...form, payment_status: e.target.value })}>{PAYMENT.map((p) => <option key={p} value={p}>{t(`dlv.pay.${p}`)}</option>)}</select></label>
      <label className="text-xs">{t('dlv.invoiceRef')}<input className="input" value={form.invoice_ref} onChange={(e) => setForm({ ...form, invoice_ref: e.target.value })} /></label>
      <label className="text-xs">{t('dlv.invoiceDate')}<input className="input" type="date" value={form.invoice_date} onChange={(e) => setForm({ ...form, invoice_date: e.target.value })} /></label>
      <label className="text-xs">{t('dlv.paid')}<input className="input" type="number" min={0} step="0.001" value={form.paid_amount} onChange={(e) => setForm({ ...form, paid_amount: e.target.value })} /></label>
      <label className="text-xs">{t('dlv.paidAt')}<input className="input" type="date" value={form.paid_at} onChange={(e) => setForm({ ...form, paid_at: e.target.value })} /></label>
      {err && <p className="text-sm text-red-700 md:col-span-3">{err}</p>}
      <button className="btn-primary md:col-start-4" type="submit">{t('dlv.add')}</button>
    </form>
  )
}

// ---------------------------------------------------------------------
function HoursTab({ staff }: { staff: Staff[] }) {
  const { t, i18n } = useTranslation()
  const [month, setMonth] = useState(today().slice(0, 7))
  const [rows, setRows] = useState<{ id: string; staff_id: string; work_date: string; hours: number; activity: string; service_deliveries: { title: string } | null }[]>([])
  const [deliveries, setDeliveries] = useState<Option[]>([])
  const [form, setForm] = useState({ staff_id: '', work_date: today(), hours: '', activity: '', delivery_id: '' })
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const load = useCallback(async () => {
    const [from, to] = monthBounds(month)
    const { data, error } = await supabase.from('timesheet_entries').select('id,staff_id,work_date,hours,activity,service_deliveries(title)')
      .gte('work_date', from).lte('work_date', to).order('work_date', { ascending: false })
    if (error) setMsg({ ok: false, text: error.message })
    setRows((data ?? []) as unknown as typeof rows)
    const { data: d } = await supabase.from('service_deliveries').select('id,title').neq('status', 'annulee').order('start_date', { ascending: false }).limit(100)
    setDeliveries(((d ?? []) as { id: string; title: string }[]).map((x) => ({ id: x.id, name: x.title })))
  }, [month])
  useEffect(() => { void load() }, [load])
  const totals = useMemo(() => hoursByStaff(rows), [rows])
  const name = (id: string) => staff.find((s) => s.id === id)?.full_name ?? '—'
  const total = [...totals.values()].reduce((a, b) => a + b.hours, 0)

  async function add(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('timesheet_entries').insert({ ...form, hours: Number(form.hours), delivery_id: form.delivery_id || null })
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('dlv.saved') })
    if (!error) { setForm({ ...form, hours: '', activity: '' }); void load() }
  }
  function exportCsv() {
    download(`heures-${month}.csv`, toCsv([t('dlv.date'), t('dlv.staffMember'), t('dlv.hoursN'), t('dlv.activity'), t('dlv.delivery')],
      rows.map((r) => [r.work_date, name(r.staff_id), r.hours, r.activity, r.service_deliveries?.title ?? ''])))
  }
  return (
    <div className="space-y-4">
      <form onSubmit={add} className="card grid gap-3 md:grid-cols-6">
        <select className="input md:col-span-2" required value={form.staff_id} onChange={(e) => setForm({ ...form, staff_id: e.target.value })} aria-label={t('dlv.staffMember')}>
          <option value="">{t('dlv.staffMember')} : {t('dlv.choose')}</option>{staff.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
        </select>
        <input className="input" type="date" required max={today()} value={form.work_date} onChange={(e) => setForm({ ...form, work_date: e.target.value })} aria-label={t('dlv.date')} />
        <input className="input" type="number" required min={0.25} max={24} step={0.25} placeholder={t('dlv.hoursN')} value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value })} />
        <input className="input md:col-span-2" required minLength={2} placeholder={t('dlv.activity')} value={form.activity} onChange={(e) => setForm({ ...form, activity: e.target.value })} />
        <select className="input md:col-span-4" value={form.delivery_id} onChange={(e) => setForm({ ...form, delivery_id: e.target.value })} aria-label={t('dlv.delivery')}>
          <option value="">{t('dlv.delivery')} : {t('dlv.none')}</option>{deliveries.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <button className="btn-primary md:col-span-2" type="submit">{t('dlv.add')}</button>
      </form>
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-thread-dark' : 'text-red-700'}`}>{msg.text}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs">{t('dlv.month')}<input className="input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
        <p className="text-sm">{t('dlv.totalHours')} : <strong>{total}</strong></p>
        {rows.length > 0 && <button type="button" className="btn-ghost" onClick={exportCsv}>{t('dlv.exportCsv')}</button>}
      </div>
      {rows.length === 0 ? <p className="card text-ink-soft">{t('dlv.noHours')}</p> : (
        <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
          <div className="card p-0">
            <h3 className="p-3 text-sm font-semibold">{t('dlv.byPerson')}</h3>
            <table className="w-full text-sm"><tbody>
              {[...totals].sort((a, b) => b[1].hours - a[1].hours).map(([id, v]) => (
                <tr key={id} className="border-t border-warp"><td className="p-3">{name(id)}</td><td className="p-3 text-end">{v.hours} h</td><td className="p-3 text-end text-xs text-ink-soft">{v.days} {t('dlv.daysWorked').toLowerCase()}</td></tr>
              ))}
            </tbody></table>
          </div>
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead className="bg-loom text-ink-soft"><tr><th className="p-2 text-start">{t('dlv.date')}</th><th className="p-2 text-start">{t('dlv.staffMember')}</th><th className="p-2 text-end">{t('dlv.hoursN')}</th><th className="p-2 text-start">{t('dlv.activity')}</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.id} className="border-t border-warp"><td className="p-2">{new Date(r.work_date).toLocaleDateString(i18n.language)}</td><td className="p-2">{name(r.staff_id)}</td><td className="p-2 text-end">{r.hours}</td>
                  <td className="p-2">{r.activity}{r.service_deliveries && <span className="block text-xs text-ink-soft">{r.service_deliveries.title}</span>}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------
interface Stat { company_id: string; company_name: string; deliveries: number; realisees: number; fes: number; formations: number; assistances: number; diagnostics: number; plans_action: number; essais: number; autres: number; hours: number; amount_ht: number | null; amount_paid: number | null; last_delivery: string | null }
function StatsTab() {
  const { t, i18n } = useTranslation()
  const { roles } = useAuth()
  const money = can(roles, 'billing.manage')
  const [from, setFrom] = useState(`${new Date().getFullYear()}-01-01`)
  const [to, setTo] = useState(today())
  const [rows, setRows] = useState<Stat[]>([])
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    void supabase.rpc('company_activity_stats', { p_from: from || null, p_to: to || null }).then(({ data, error }) => {
      setErr(error?.message ?? null); setRows((data ?? []) as Stat[])
    })
  }, [from, to])
  const cols: { key: keyof Stat; label: string }[] = [
    { key: 'deliveries', label: t('dlv.deliveries') }, { key: 'realisees', label: t('dlv.realisees') }, { key: 'fes', label: t('dlv.cat.fes') },
    { key: 'formations', label: t('dlv.cat.formation') }, { key: 'assistances', label: t('dlv.cat.assistance_technique') }, { key: 'diagnostics', label: t('dlv.cat.diagnostic') },
    { key: 'plans_action', label: t('dlv.cat.plan_action') }, { key: 'essais', label: t('dlv.cat.essai_laboratoire') }, { key: 'autres', label: t('dlv.cat.autre') }, { key: 'hours', label: t('dlv.hoursN') },
  ]
  function exportCsv() {
    const header = [t('dlv.company'), ...cols.map((c) => c.label), ...(money ? [t('dlv.amountHt'), t('dlv.amountPaid')] : []), t('dlv.last')]
    download(`activite-entreprises-${from}-${to}.csv`, toCsv(header, rows.map((r) => [r.company_name, ...cols.map((c) => r[c.key] as number), ...(money ? [r.amount_ht, r.amount_paid] : []), r.last_delivery])))
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs">{t('dlv.from')}<input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="text-xs">{t('dlv.to')}<input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        {rows.length > 0 && <button type="button" className="btn-ghost" onClick={exportCsv}>{t('dlv.exportCsv')}</button>}
      </div>
      {err && <p className="text-sm text-red-700">{err}</p>}
      {rows.length === 0 ? <p className="card text-ink-soft">{t('dlv.noStats')}</p> : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-loom text-ink-soft"><tr>
              <th className="p-2 text-start">{t('dlv.company')}</th>{cols.map((c) => <th key={c.key} className="p-2 text-end">{c.label}</th>)}
              {money && <><th className="p-2 text-end">{t('dlv.amountHt')}</th><th className="p-2 text-end">{t('dlv.amountPaid')}</th></>}
              <th className="p-2 text-start">{t('dlv.last')}</th>
            </tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.company_id} className="border-t border-warp">
                <td className="p-2 font-medium">{r.company_name}</td>{cols.map((c) => <td key={c.key} className="p-2 text-end">{Number(r[c.key]) || '·'}</td>)}
                {money && <><td className="p-2 text-end">{formatTnd(r.amount_ht, i18n.language)}</td><td className="p-2 text-end">{formatTnd(r.amount_paid, i18n.language)}</td></>}
                <td className="p-2 text-xs">{r.last_delivery ? new Date(r.last_delivery).toLocaleDateString(i18n.language) : '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------
function StaffTab({ staff, reload }: { staff: Staff[]; reload: () => Promise<void> }) {
  const { t } = useTranslation()
  const { roles } = useAuth()
  const canWrite = can(roles, 'billing.manage')
  const [profiles, setProfiles] = useState<{ id: string; full_name: string | null }[]>([])
  const [form, setForm] = useState({ full_name: '', job_title: '', user_id: '' })
  const [msg, setMsg] = useState<string | null>(null)
  useEffect(() => { void supabase.from('profiles').select('id,full_name').order('full_name').then(({ data }) => setProfiles(data ?? [])) }, [])
  async function add(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('staff_members').insert({ full_name: form.full_name.trim(), job_title: form.job_title.trim() || null, user_id: form.user_id || null })
    setMsg(error?.message ?? null); if (!error) { setForm({ full_name: '', job_title: '', user_id: '' }); void reload() }
  }
  async function toggle(s: Staff) {
    const { error } = await supabase.from('staff_members').update({ active: !s.active }).eq('id', s.id)
    setMsg(error?.message ?? null); void reload()
  }
  return (
    <div className="space-y-4">
      {canWrite && (
        <form onSubmit={add} className="card grid gap-3 md:grid-cols-4">
          <input className="input" required minLength={3} placeholder={t('dlv.fullName')} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          <input className="input" placeholder={t('dlv.jobTitle')} value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} />
          <select className="input" value={form.user_id} onChange={(e) => setForm({ ...form, user_id: e.target.value })} aria-label={t('dlv.linkedAccount')}>
            <option value="">{t('dlv.linkedAccount')} : {t('dlv.noAccount')}</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name ?? p.id.slice(0, 8)}</option>)}
          </select>
          <button className="btn-primary" type="submit">{t('dlv.addStaff')}</button>
        </form>
      )}
      {msg && <p className="text-sm text-red-700">{msg}</p>}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-loom text-ink-soft"><tr><th className="p-3 text-start">{t('dlv.fullName')}</th><th className="p-3 text-start">{t('dlv.jobTitle')}</th><th className="p-3 text-start">{t('dlv.linkedAccount')}</th><th className="p-3 text-start">{t('dlv.active')}</th></tr></thead>
          <tbody>{staff.map((s) => (
            <tr key={s.id} className="border-t border-warp">
              <td className="p-3 font-medium">{s.full_name}</td><td className="p-3">{s.job_title ?? '—'}</td>
              <td className="p-3 text-xs">{s.user_id ? (profiles.find((p) => p.id === s.user_id)?.full_name ?? '✓') : t('dlv.noAccount')}</td>
              <td className="p-3"><input type="checkbox" checked={s.active} disabled={!canWrite} onChange={() => void toggle(s)} aria-label={t('dlv.active')} /></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  )
}

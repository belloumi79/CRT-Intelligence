// Pipeline CRM : opportunités par étape (tableau en colonnes), création et avancement.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import { can } from '../../lib/roles'
import { STAGES, groupByStage, nextStage, openPipelineValue, winRate, type Stage } from '../../lib/crm'
import { formatTnd } from '../../lib/deliveries'

interface Opp { id: string; company_id: string; title: string; stage: Stage; estimated_value: number | null; expected_close: string | null; lost_reason: string | null; is_demo: boolean; companies: { name: string } | null }
const EMPTY = { company_id: '', title: '', estimated_value: '', expected_close: '', notes: '' }

export default function Pipeline() {
  const { t, i18n } = useTranslation()
  const { roles } = useAuth()
  const canWrite = can(roles, 'companies.manage')
  const [rows, setRows] = useState<Opp[]>([])
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([])
  const [form, setForm] = useState(EMPTY)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('crm_opportunities')
      .select('id,company_id,title,stage,estimated_value,expected_close,lost_reason,is_demo,companies(name)').order('updated_at', { ascending: false })
    if (error) setMsg({ ok: false, text: error.message })
    setRows((data ?? []) as unknown as Opp[])
  }, [])
  useEffect(() => {
    void load()
    void supabase.from('companies').select('id,name').order('name').then(({ data }) => setCompanies(data ?? []))
  }, [load])

  const groups = useMemo(() => groupByStage(rows), [rows])
  const rate = winRate(rows)

  async function add(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('crm_opportunities').insert({
      company_id: form.company_id, title: form.title.trim(), notes: form.notes.trim() || null,
      estimated_value: form.estimated_value ? Number(form.estimated_value) : null, expected_close: form.expected_close || null,
    })
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('crm.saved') })
    if (!error) { setForm(EMPTY); void load() }
  }
  async function move(o: Opp, stage: Stage) {
    let lost_reason: string | null = o.lost_reason
    if (stage === 'perdu') {
      lost_reason = window.prompt(t('crm.lostReasonPrompt'))?.trim() || null
      if (!lost_reason) return
    }
    const { error } = await supabase.from('crm_opportunities').update({ stage, lost_reason }).eq('id', o.id)
    if (error) setMsg({ ok: false, text: error.message }); void load()
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('crm.pipeline')}</h1>
          <p className="mt-1 text-sm text-ink-soft">{t('crm.pipelineHint')}</p>
        </div>
        <dl className="flex gap-6 text-sm">
          <div><dt className="text-ink-soft">{t('crm.openValue')}</dt><dd className="font-semibold">{formatTnd(openPipelineValue(rows), i18n.language)}</dd></div>
          <div><dt className="text-ink-soft">{t('crm.winRate')}</dt><dd className="font-semibold">{rate == null ? '—' : `${rate} %`}</dd></div>
        </dl>
      </div>
      {canWrite && (
        <form onSubmit={add} className="card grid gap-3 md:grid-cols-5">
          <select className="input" required value={form.company_id} onChange={(e) => setForm({ ...form, company_id: e.target.value })} aria-label={t('crm.company')}>
            <option value="">{t('crm.company')} : {t('crm.choose')}</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input className="input md:col-span-2" required minLength={3} placeholder={t('crm.oppTitle')} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <input className="input" type="number" min={0} step="0.001" placeholder={t('crm.value')} value={form.estimated_value} onChange={(e) => setForm({ ...form, estimated_value: e.target.value })} />
          <input className="input" type="date" value={form.expected_close} onChange={(e) => setForm({ ...form, expected_close: e.target.value })} aria-label={t('crm.expectedClose')} />
          <input className="input md:col-span-4" placeholder={t('crm.notes')} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          <button className="btn-primary" type="submit">{t('crm.addOpp')}</button>
        </form>
      )}
      {companies.length === 0 && <p className="text-sm text-ink-soft">{t('crm.noCompanies')} <Link to="/admin/entreprises" className="underline">{t('adminx.companies')}</Link></p>}
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-thread-dark' : 'text-red-700'}`}>{msg.text}</p>}
      <div className="flex gap-3 overflow-x-auto pb-2">
        {STAGES.map((s) => (
          <section key={s} className="w-64 shrink-0 rounded-lg border border-warp bg-white" aria-label={t(`crm.stage.${s}`)}>
            <header className="flex items-center justify-between border-b border-warp px-3 py-2">
              <h2 className="text-sm font-semibold">{t(`crm.stage.${s}`)}</h2>
              <span className="rounded-full bg-loom px-2 text-xs">{groups[s].length}</span>
            </header>
            <ul className="space-y-2 p-2">
              {groups[s].map((o) => {
                const nxt = nextStage(o.stage)
                return (
                  <li key={o.id} className="rounded border border-warp p-2 text-sm">
                    <Link to={`/admin/entreprises/${o.company_id}`} className="text-xs text-ink-soft underline">{o.companies?.name}</Link>
                    <p className="font-medium">{o.title} {o.is_demo && <span className="rounded bg-signal/20 px-1 text-xs">{t('adminx.demo')}</span>}</p>
                    {o.estimated_value != null && <p className="text-xs">{formatTnd(o.estimated_value, i18n.language)}</p>}
                    {o.expected_close && <p className="text-xs text-ink-soft">{t('crm.expectedClose')} : {new Date(o.expected_close).toLocaleDateString(i18n.language)}</p>}
                    {o.stage === 'perdu' && o.lost_reason && <p className="text-xs text-red-700">{o.lost_reason}</p>}
                    {canWrite && (
                      <div className="mt-2 flex items-center gap-1">
                        {nxt && <button type="button" className="btn-ghost px-2 py-0.5 text-xs" onClick={() => void move(o, nxt)}>→ {t(`crm.stage.${nxt}`)}</button>}
                        <select className="input ms-auto w-auto px-1 py-0.5 text-xs" value={o.stage} onChange={(e) => void move(o, e.target.value as Stage)} aria-label={t('crm.moveTo')}>
                          {STAGES.map((x) => <option key={x} value={x}>{t(`crm.stage.${x}`)}</option>)}
                        </select>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}

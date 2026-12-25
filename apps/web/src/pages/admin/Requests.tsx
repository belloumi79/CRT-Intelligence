// Traitement des demandes des industriels par l'équipe CRM.
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import { can } from '../../lib/roles'
import { REQUEST_STATUSES, isOverdue } from '../../lib/crm'

interface Req { id: string; company_id: string; subject: string; message: string; status: string; response: string | null; assigned_to: string | null; created_at: string; companies: { name: string } | null; services: { title_fr: string } | null }

export default function Requests() {
  const { t, i18n } = useTranslation()
  const { roles } = useAuth()
  const canWrite = can(roles, 'companies.manage')
  const [rows, setRows] = useState<Req[]>([])
  const [filter, setFilter] = useState('open')
  const [staff, setStaff] = useState<{ id: string; full_name: string | null }[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    let q = supabase.from('service_requests').select('id,company_id,subject,message,status,response,assigned_to,created_at,companies(name),services(title_fr)')
    if (filter === 'open') q = q.in('status', ['nouvelle', 'en_cours'])
    else if (filter) q = q.eq('status', filter)
    const { data, error } = await q.order('created_at', { ascending: false }).limit(200)
    if (error) setMsg({ ok: false, text: error.message })
    setRows((data ?? []) as unknown as Req[])
  }, [filter])
  useEffect(() => { void load() }, [load])
  useEffect(() => {
    void supabase.from('staff_members').select('user_id,full_name').not('user_id', 'is', null).eq('active', true)
      .then(({ data }) => setStaff(((data ?? []) as { user_id: string; full_name: string }[]).map((s) => ({ id: s.user_id, full_name: s.full_name }))))
  }, [])

  async function update(r: Req, patch: Partial<Req>) {
    const { error } = await supabase.from('service_requests').update(patch).eq('id', r.id)
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('crm.saved') }); void load()
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t('crm.requests')}</h1>
        <p className="mt-1 text-sm text-ink-soft">{t('crm.requestsHint')}</p>
      </div>
      <select className="input w-auto" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t('adminx.filter')}>
        <option value="open">{t('crm.openRequests')}</option><option value="">{t('crm.allRequests')}</option>
        {REQUEST_STATUSES.map((s) => <option key={s} value={s}>{t(`crm.rs.${s}`)}</option>)}
      </select>
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-thread-dark' : 'text-red-700'}`}>{msg.text}</p>}
      {rows.length === 0 ? <p className="card text-ink-soft">{t('crm.noRequests')}</p> : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.id} className="card space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs text-ink-soft">
                    <Link to={`/admin/entreprises/${r.company_id}`} className="underline">{r.companies?.name}</Link> · {new Date(r.created_at).toLocaleString(i18n.language)}
                    {r.services && ` · ${r.services.title_fr}`}
                    {isOverdue(r.status, r.created_at) && <span className="ms-2 rounded bg-red-100 px-1 text-red-800">{t('crm.overdue')}</span>}
                  </p>
                  <p className="font-medium">{r.subject}</p>
                </div>
                {canWrite ? (
                  <div className="flex gap-2">
                    <select className="input w-auto py-1 text-sm" value={r.assigned_to ?? ''} onChange={(e) => void update(r, { assigned_to: e.target.value || null })} aria-label={t('crm.assignee')}>
                      <option value="">{t('crm.assignee')} : —</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
                    </select>
                    <select className="input w-auto py-1 text-sm" value={r.status} onChange={(e) => void update(r, { status: e.target.value })} aria-label={t('adminx.status')}>
                      {REQUEST_STATUSES.map((s) => <option key={s} value={s}>{t(`crm.rs.${s}`)}</option>)}
                    </select>
                  </div>
                ) : <span className="text-sm">{t(`crm.rs.${r.status}`)}</span>}
              </div>
              <p className="whitespace-pre-line text-sm">{r.message}</p>
              {r.response && <p className="rounded bg-loom p-2 text-sm"><strong>{t('crm.response')} :</strong> {r.response}</p>}
              {canWrite && r.status !== 'close' && (
                <div className="flex flex-col gap-2 md:flex-row">
                  <textarea className="input flex-1" rows={2} placeholder={t('crm.responsePlaceholder')} value={drafts[r.id] ?? ''} onChange={(e) => setDrafts({ ...drafts, [r.id]: e.target.value })} />
                  <button type="button" className="btn-primary self-end" disabled={!(drafts[r.id] ?? '').trim()}
                    onClick={() => { void update(r, { response: drafts[r.id].trim(), status: 'repondue' }); setDrafts({ ...drafts, [r.id]: '' }) }}>{t('crm.sendResponse')}</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

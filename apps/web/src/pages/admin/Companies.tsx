import { Link } from 'react-router-dom'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import { can } from '../../lib/roles'

interface Company { id: string; name: string; city: string | null; governorate: string | null; website: string | null; size_band: string | null; status: string; is_demo: boolean }
const SIZES = ['', '1-9', '10-49', '50-199', '200-499', '500+']
const EMPTY = { name: '', city: '', governorate: '', website: '', size_band: '' }

export default function Companies() {
  const { t } = useTranslation()
  const { roles } = useAuth()
  const [rows, setRows] = useState<Company[]>([])
  const [form, setForm] = useState(EMPTY)
  const [msg, setMsg] = useState<string | null>(null)
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('companies').select('id,name,city,governorate,website,size_band,status,is_demo').order('name')
    setMsg(error?.message ?? null); setRows((data ?? []) as Company[])
  }, [])
  useEffect(() => { void load() }, [load])
  async function add(e: FormEvent) {
    e.preventDefault()
    const clean: Record<string, string | null> = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim() || null]))
    const { error } = await supabase.from('companies').insert(clean as { name: string })
    setMsg(error?.message ?? null); if (!error) { setForm(EMPTY); void load() }
  }
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t('adminx.companies')}</h1>
      {can(roles, 'companies.manage') && <form onSubmit={add} className="card grid gap-3 md:grid-cols-3">
        <input className="input" placeholder={t('adminx.name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        <input className="input" placeholder={t('adminx.governorate')} value={form.governorate} onChange={(e) => setForm({ ...form, governorate: e.target.value })} />
        <input className="input" placeholder={t('adminx.city')} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
        <input className="input" type="url" placeholder={t('adminx.website')} value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
        <select className="input" value={form.size_band} onChange={(e) => setForm({ ...form, size_band: e.target.value })} aria-label={t('adminx.size')}>
          {SIZES.map((s) => <option key={s} value={s}>{s || `${t('adminx.size')} : —`}</option>)}
        </select>
        <button className="btn-primary" type="submit">{t('adminx.add')}</button>
      </form>}
      {msg && <p className="text-sm text-red-700">{msg}</p>}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-loom text-ink-soft"><tr><th className="p-3 text-start">{t('adminx.name')}</th><th className="p-3 text-start">{t('adminx.governorate')}</th><th className="p-3 text-start">{t('adminx.size')}</th><th className="p-3 text-start">{t('adminx.status')}</th></tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className="border-t border-warp">
                <td className="p-3 font-medium"><Link to={`/admin/entreprises/${c.id}`} className="underline">{c.name}</Link> {c.is_demo && <span className="ms-1 rounded bg-signal/20 px-1 text-xs">{t('adminx.demo')}</span>}</td>
                <td className="p-3">{[c.city, c.governorate].filter(Boolean).join(', ')}</td>
                <td className="p-3">{c.size_band ?? '—'}</td>
                <td className="p-3">{t(`crm.cstatus.${c.status}`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'

const STAFF = ['admin', 'direction', 'expert', 'veille', 'crm']

export default function Dashboard() {
  const { t } = useTranslation()
  const [stats, setStats] = useState<Record<string, number | null>>({})
  useEffect(() => {
    void (async () => {
      const [act, prop, prof, staff] = await Promise.all([
        supabase.from('categories').select('id', { count: 'exact', head: true }).eq('status', 'active'),
        supabase.from('categories').select('id', { count: 'exact', head: true }).eq('status', 'proposed'),
        supabase.from('profiles').select('id', { count: 'exact', head: true }),
        supabase.from('user_roles').select('user_id', { count: 'exact', head: true }).in('role', STAFF),
      ])
      setStats({ categories: act.count, proposed: prop.count, users: prof.count, staff: staff.count })
    })()
  }, [])
  return (
    <div>
      <h1 className="text-2xl font-bold">{t('admin.dashboard')}</h1>
      <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {(['categories', 'proposed', 'users', 'staff'] as const).map((k) => (
          <div key={k} className="card">
            <dt className="text-sm text-ink-soft">{t(`admin.stats.${k}`)}</dt>
            <dd className="mt-1 text-3xl font-bold">{stats[k] ?? '—'}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

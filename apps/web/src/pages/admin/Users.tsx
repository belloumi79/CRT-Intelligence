import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { APP_ROLES, type AppRole } from '../../lib/roles'
import { useAuth } from '../../auth/AuthProvider'

interface Row { id: string; full_name: string | null; organization: string | null; roles: AppRole[] }

export default function Users() {
  const { t } = useTranslation()
  const { session } = useAuth()
  const [rows, setRows] = useState<Row[]>([])
  const [msg, setMsg] = useState<string | null>(null)

  const load = useCallback(async () => {
    const [p, r] = await Promise.all([
      supabase.from('profiles').select('id,full_name,organization').order('created_at'),
      supabase.from('user_roles').select('user_id,role'),
    ])
    if (p.error || r.error) { setMsg((p.error ?? r.error)!.message); return }
    const byUser = new Map<string, AppRole[]>()
    for (const x of r.data ?? []) byUser.set(x.user_id, [...(byUser.get(x.user_id) ?? []), x.role as AppRole])
    setRows((p.data ?? []).map((u) => ({ ...u, roles: byUser.get(u.id) ?? [] })))
  }, [])
  useEffect(() => { void load() }, [load])

  async function toggle(u: Row, role: AppRole) {
    const has = u.roles.includes(role)
    const { error } = has
      ? await supabase.from('user_roles').delete().eq('user_id', u.id).eq('role', role)
      : await supabase.from('user_roles').insert({ user_id: u.id, role, granted_by: session?.user.id })
    setMsg(error ? error.message : null); void load()
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t('admin.users')}</h1>
      {msg && <p className="text-sm text-red-700">{msg}</p>}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-loom text-ink-soft"><tr><th className="p-3 text-start">{t('admin.usr.name')}</th><th className="p-3 text-start">{t('admin.usr.roles')}</th></tr></thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id} className="border-t border-warp align-top">
                <td className="p-3"><p className="font-medium">{u.full_name || '—'}</p><p className="text-xs text-ink-soft">{u.organization}</p></td>
                <td className="flex flex-wrap gap-1 p-3">
                  {APP_ROLES.map((role) => (
                    <button key={role} type="button" onClick={() => void toggle(u, role)}
                      disabled={u.id === session?.user.id && role === 'admin'}
                      className={`rounded-full border px-2 py-0.5 text-xs ${u.roles.includes(role) ? 'border-thread bg-thread text-white' : 'border-warp text-ink-soft hover:border-thread'}`}
                      aria-pressed={u.roles.includes(role)}>{role}</button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

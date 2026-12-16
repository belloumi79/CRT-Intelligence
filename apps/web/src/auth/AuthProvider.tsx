import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase, supabaseConfigured } from '../lib/supabase'
import { isAppRole, type AppRole } from '../lib/roles'

interface AuthState {
  session: Session | null
  roles: AppRole[]
  loading: boolean
  refreshRoles: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [roles, setRoles] = useState<AppRole[]>([])
  const [loading, setLoading] = useState(supabaseConfigured)

  const loadRoles = useCallback(async (s: Session | null) => {
    if (!s) { setRoles([]); return }
    const { data, error } = await supabase.rpc('current_user_roles')
    if (error) { setRoles([]); return }
    setRoles(((data ?? []) as unknown[]).filter(isAppRole))
  }, [])

  useEffect(() => {
    if (!supabaseConfigured) return
    let active = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return
      setSession(data.session)
      await loadRoles(data.session)
      if (active) setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s)
      void loadRoles(s)
    })
    return () => { active = false; sub.subscription.unsubscribe() }
  }, [loadRoles])

  const value = useMemo<AuthState>(() => ({
    session, roles, loading,
    refreshRoles: () => loadRoles(session),
    signOut: async () => { await supabase.auth.signOut(); setRoles([]) },
  }), [session, roles, loading, loadRoles])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>')
  return ctx
}

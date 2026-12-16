import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from './AuthProvider'
import { can, type Permission } from '../lib/roles'

export function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth()
  const { t } = useTranslation()
  const location = useLocation()
  if (loading) return <p className="p-8 text-ink-soft">{t('common.loading')}</p>
  if (!session) return <Navigate to="/connexion" replace state={{ from: location.pathname }} />
  return <>{children}</>
}

export function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { roles } = useAuth()
  const { t } = useTranslation()
  return (
    <RequireAuth>
      {can(roles, permission)
        ? children
        : <div className="mx-auto max-w-xl p-10 text-center"><p className="card text-ink-soft">{t('admin.forbidden')}</p></div>}
    </RequireAuth>
  )
}

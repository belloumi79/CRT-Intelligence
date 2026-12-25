import { NavLink, Outlet } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../auth/AuthProvider'
import { can } from '../../lib/roles'

export default function AdminLayout() {
  const { t } = useTranslation()
  const { roles } = useAuth()
  const cls = ({ isActive }: { isActive: boolean }) =>
    `block rounded px-3 py-2 text-sm ${isActive ? 'bg-ink text-white' : 'text-ink hover:bg-warp/50'}`
  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 md:grid-cols-[220px_1fr]">
      <aside>
        <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-ink-soft">{t('admin.title')}</p>
        <nav className="space-y-1">
          <NavLink to="/admin" end className={cls}>{t('admin.dashboard')}</NavLink>
          {can(roles, 'regwatch.read') && <NavLink to="/admin/reglementaire" className={cls}>{t('adminx.regwatch')}</NavLink>}
          {can(roles, 'documents.review') && <NavLink to="/admin/documents" className={cls}>{t('adminx.documents')}</NavLink>}
          {can(roles, 'sources.manage') && <NavLink to="/admin/sources" className={cls}>{t('adminx.sources')}</NavLink>}
          {can(roles, 'editorial.write') && <NavLink to="/admin/redaction" className={cls}>{t('adminx.editorial')}</NavLink>}
          {can(roles, 'crm.read') && <NavLink to="/admin/crm" className={cls}>{t('adminx.pipeline')}</NavLink>}
          {can(roles, 'crm.read') && <NavLink to="/admin/demandes" className={cls}>{t('adminx.requests')}</NavLink>}
          {can(roles, 'deliveries.read') && <NavLink to="/admin/prestations" className={cls}>{t('adminx.deliveries')}</NavLink>}
          {can(roles, 'crm.read') && <NavLink to="/admin/entreprises" className={cls}>{t('adminx.companies')}</NavLink>}
          {can(roles, 'categories.manage') && <NavLink to="/admin/taxonomie" className={cls}>{t('admin.categories')}</NavLink>}
          {can(roles, 'users.manage') && <NavLink to="/admin/utilisateurs" className={cls}>{t('admin.users')}</NavLink>}
        </nav>
      </aside>
      <section><Outlet /></section>
    </div>
  )
}

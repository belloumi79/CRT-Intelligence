import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { LanguageSwitcher } from './LanguageSwitcher'
import { useAuth } from '../auth/AuthProvider'
import { can, isStaff } from '../lib/roles'

export const PUBLIC_NAV = [
  ['/', 'home'], ['/crt', 'about'], ['/actualites', 'news'], ['/veille', 'watch'], ['/assistant', 'assistant'],
  ['/innovations', 'innovations'], ['/reglementation', 'regulation'], ['/publications', 'publications'],
  ['/prestations', 'services'], ['/entreprises', 'companies'], ['/partenaires', 'partners'], ['/contact', 'contact'],
] as const

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-3">
      <img src="/favicon.svg" alt="" className="h-9 w-9" />
      <span className="leading-tight">
        <span className="block text-base font-bold tracking-tight text-white">CRT Intelligence</span>
        <span className="block text-[11px] uppercase tracking-widest text-thread">CRT-CETTEX</span>
      </span>
    </Link>
  )
}

export function Layout() {
  const { t } = useTranslation()
  const { session, roles, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `rounded px-2 py-1 text-sm ${isActive ? 'bg-white/10 text-white' : 'text-white/75 hover:text-white'}`

  return (
    <div className="flex min-h-screen flex-col bg-loom text-ink">
      <a href="#main" className="sr-only focus:not-sr-only">Aller au contenu</a>
      <header className="weave-bg sticky top-0 z-30 shadow">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
          <Logo />
          <div className="flex items-center gap-3">
            <LanguageSwitcher />
            {session ? (
              <>
                {can(roles, 'admin.access') && <NavLink to="/admin" className={linkCls}>{t('nav.admin')}</NavLink>}
                {!isStaff(roles) && <NavLink to="/espace" className={linkCls}>{t('nav.space')}</NavLink>}
                <NavLink to="/compte" className={linkCls}>{t('nav.account')}</NavLink>
                <button type="button" onClick={() => void signOut()} className="text-sm text-white/75 hover:text-white">{t('nav.logout')}</button>
              </>
            ) : (
              <NavLink to="/connexion" className="btn-primary">{t('nav.login')}</NavLink>
            )}
            <button type="button" className="text-white lg:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>{t('nav.menu')}</button>
          </div>
        </div>
        <nav className={`mx-auto max-w-7xl flex-wrap gap-1 px-4 pb-3 ${open ? 'flex' : 'hidden lg:flex'}`} aria-label="Principale">
          {PUBLIC_NAV.map(([to, key]) => (
            <NavLink key={to} to={to} end={to === '/'} className={linkCls} onClick={() => setOpen(false)}>{t(`nav.${key}`)}</NavLink>
          ))}
        </nav>
      </header>
      <main id="main" className="flex-1"><Outlet /></main>
      <footer className="border-t border-warp bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-1 px-4 py-6 text-sm text-ink-soft sm:flex-row sm:justify-between">
          <span>© {new Date().getFullYear()} {t('footer.rights')}</span>
          <span>{t('footer.free')}</span>
        </div>
      </footer>
    </div>
  )
}

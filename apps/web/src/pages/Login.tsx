import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase, supabaseConfigured } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'

type Mode = 'signin' | 'signup' | 'reset'
export const MIN_PASSWORD = 10

export function validateCredentials(email: string, password: string, mode: Mode): string | null {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'email'
  if (mode === 'signup' && password.length < MIN_PASSWORD) return 'password'
  if (mode === 'signin' && password.length === 0) return 'password'
  return null
}

export default function Login() {
  const { t, i18n } = useTranslation()
  const { session } = useAuth()
  const location = useLocation()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  if (session) return <Navigate to={(location.state as { from?: string } | null)?.from ?? '/compte'} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setMessage(null)
    const invalid = validateCredentials(email, password, mode)
    if (invalid) { setMessage({ kind: 'err', text: invalid === 'password' ? t('auth.passwordHint') : t('auth.email') }); return }
    setBusy(true)
    try {
      const redirectTo = `${window.location.origin}/compte`
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else if (mode === 'signup') {
        const { error } = await supabase.auth.signUp({ email, password,
          options: { emailRedirectTo: redirectTo, data: { full_name: fullName, preferred_language: i18n.language } } })
        if (error) throw error
        setMessage({ kind: 'ok', text: t('auth.checkEmail') })
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
        if (error) throw error
        setMessage({ kind: 'ok', text: t('auth.resetSent') })
      }
    } catch (err) {
      setMessage({ kind: 'err', text: err instanceof Error ? err.message : t('auth.error') })
    } finally { setBusy(false) }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <form onSubmit={submit} className="card space-y-4" noValidate>
        <h1 className="text-xl font-bold">{mode === 'signup' ? t('auth.signUp') : mode === 'reset' ? t('auth.forgot') : t('auth.signIn')}</h1>
        {!supabaseConfigured && <p className="text-sm text-red-700">{t('auth.notConfigured')}</p>}
        {mode === 'signup' && (
          <div><label className="label" htmlFor="fullName">{t('auth.fullName')}</label>
            <input id="fullName" className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" /></div>
        )}
        <div><label className="label" htmlFor="email">{t('auth.email')}</label>
          <input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></div>
        {mode !== 'reset' && (
          <div><label className="label" htmlFor="password">{t('auth.password')}</label>
            <input id="password" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} minLength={mode === 'signup' ? MIN_PASSWORD : undefined} required />
            {mode === 'signup' && <p className="mt-1 text-xs text-ink-soft">{t('auth.passwordHint')}</p>}</div>
        )}
        {message && <p role="status" className={`text-sm ${message.kind === 'ok' ? 'text-thread-dark' : 'text-red-700'}`}>{message.text}</p>}
        <button type="submit" className="btn-primary w-full" disabled={busy || !supabaseConfigured}>
          {mode === 'signup' ? t('auth.signUp') : mode === 'reset' ? t('auth.sendReset') : t('auth.signIn')}
        </button>
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          {mode !== 'signin' && <button type="button" className="text-thread-dark underline" onClick={() => setMode('signin')}>{t('auth.haveAccount')} {t('auth.signIn')}</button>}
          {mode !== 'signup' && <button type="button" className="text-thread-dark underline" onClick={() => setMode('signup')}>{t('auth.noAccount')} {t('auth.signUp')}</button>}
          {mode === 'signin' && <button type="button" className="text-ink-soft underline" onClick={() => setMode('reset')}>{t('auth.forgot')}</button>}
        </div>
      </form>
    </div>
  )
}

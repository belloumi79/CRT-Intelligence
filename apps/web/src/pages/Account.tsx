import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { PageHeader } from '../components/EmptyState'
import { LANGUAGES } from '../i18n'
import { NotificationSettings } from '../components/NotificationSettings'

interface Profile { full_name: string | null; organization: string | null; job_title: string | null; preferred_language: string }

export default function Account() {
  const { t, i18n } = useTranslation()
  const { session, roles } = useAuth()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [status, setStatus] = useState<string | null>(null)

  useEffect(() => {
    if (!session) return
    void supabase.from('profiles').select('full_name,organization,job_title,preferred_language')
      .eq('id', session.user.id).single().then(({ data, error }) => {
        if (error) setStatus(error.message); else setProfile(data as Profile)
      })
  }, [session])

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!session || !profile) return
    const { error } = await supabase.from('profiles').update(profile).eq('id', session.user.id)
    setStatus(error ? error.message : t('account.saved'))
    if (!error) void i18n.changeLanguage(profile.preferred_language)
  }

  return (
    <>
      <PageHeader title={t('account.title')} subtitle={session?.user.email ?? ''} />
      <div className="mx-auto max-w-2xl px-4 py-10">
        {!profile ? <p className="text-ink-soft">{status ?? t('common.loading')}</p> : (
          <form onSubmit={save} className="card space-y-4">
            {([['full_name', 'auth.fullName'], ['organization', 'account.organization'], ['job_title', 'account.jobTitle']] as const).map(([k, label]) => (
              <div key={k}><label className="label" htmlFor={k}>{t(label)}</label>
                <input id={k} className="input" value={profile[k] ?? ''} onChange={(e) => setProfile({ ...profile, [k]: e.target.value })} /></div>
            ))}
            <div><label className="label" htmlFor="lang">{t('account.language')}</label>
              <select id="lang" className="input" value={profile.preferred_language} onChange={(e) => setProfile({ ...profile, preferred_language: e.target.value })}>
                {LANGUAGES.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
              </select></div>
            <p className="text-sm text-ink-soft">{t('account.roles')} : {roles.join(', ') || '—'}</p>
            {status && <p role="status" className="text-sm text-thread-dark">{status}</p>}
            <button className="btn-primary" type="submit">{t('account.save')}</button>
          </form>
        )}
        {session && <NotificationSettings userId={session.user.id} />}
      </div>
    </>
  )
}

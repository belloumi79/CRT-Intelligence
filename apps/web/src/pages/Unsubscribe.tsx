// Désinscription en un clic depuis un e-mail (sans connexion).
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { supabase } from '../lib/supabase'
import { PageHeader } from '../components/EmptyState'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default function Unsubscribe() {
  const { t } = useTranslation()
  const [params] = useSearchParams()
  const token = params.get('t') ?? ''
  const [state, setState] = useState<'idle' | 'done' | 'invalid'>(UUID.test(token) ? 'idle' : 'invalid')
  useEffect(() => {
    if (!UUID.test(token)) return
    void supabase.rpc('unsubscribe_email', { p_token: token }).then(({ data, error }) => setState(!error && data ? 'done' : 'invalid'))
  }, [token])
  return (
    <>
      <PageHeader title={t('notif.unsubTitle')} />
      <div className="mx-auto max-w-xl px-4 py-10">
        <p className="card">{state === 'idle' ? t('common.loading') : state === 'done' ? t('notif.unsubDone') : t('notif.unsubInvalid')}</p>
      </div>
    </>
  )
}

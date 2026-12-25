// Préférences de notification par e-mail (opt-in explicite, domaines suivis).
import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../lib/supabase'
import { localizedName, useCategories } from '../lib/useCategories'

interface Prefs { email_enabled: boolean; immediate: boolean; daily_digest: boolean; category_ids: string[]; include_regulatory: boolean }
const DEFAULT: Prefs = { email_enabled: false, immediate: true, daily_digest: true, category_ids: [], include_regulatory: true }

export function NotificationSettings({ userId }: { userId: string }) {
  const { t, i18n } = useTranslation()
  const { data: cats } = useCategories()
  const [p, setP] = useState<Prefs>(DEFAULT)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => {
    void supabase.from('notification_preferences').select('email_enabled,immediate,daily_digest,category_ids,include_regulatory').eq('user_id', userId).maybeSingle()
      .then(({ data }) => { if (data) setP(data as Prefs) })
  }, [userId])
  async function save(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase.from('notification_preferences').upsert({ user_id: userId, ...p })
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('notif.saved') })
  }
  const toggleCat = (id: string) => setP({ ...p, category_ids: p.category_ids.includes(id) ? p.category_ids.filter((x) => x !== id) : [...p.category_ids, id] })
  const active = cats.filter((c) => c.status === 'active' && !c.parent_id)
  return (
    <form onSubmit={save} className="card mt-6 space-y-4">
      <h2 className="text-lg font-semibold">{t('notif.title')}</h2>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={p.email_enabled} onChange={(e) => setP({ ...p, email_enabled: e.target.checked })} />
        <span>{t('notif.consent')}</span>
      </label>
      <fieldset disabled={!p.email_enabled} className="space-y-3 disabled:opacity-50">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.immediate} onChange={(e) => setP({ ...p, immediate: e.target.checked })} />{t('notif.immediate')}</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.daily_digest} onChange={(e) => setP({ ...p, daily_digest: e.target.checked })} />{t('notif.digest')}</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.include_regulatory} onChange={(e) => setP({ ...p, include_regulatory: e.target.checked })} />{t('notif.regulatory')}</label>
        <div>
          <p className="label">{t('notif.domains')}</p>
          <p className="mb-2 text-xs text-ink-soft">{t('notif.domainsHint')}</p>
          <div className="flex flex-wrap gap-2">
            {active.map((c) => (
              <button key={c.id} type="button" onClick={() => toggleCat(c.id)} aria-pressed={p.category_ids.includes(c.id)}
                className={`rounded-full border px-3 py-1 text-xs ${p.category_ids.includes(c.id) ? 'border-ink bg-ink text-white' : 'border-warp bg-white'}`}>{localizedName(c, i18n.language)}</button>
            ))}
          </div>
        </div>
      </fieldset>
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-thread-dark' : 'text-red-700'}`}>{msg.text}</p>}
      <button className="btn-primary" type="submit">{t('notif.save')}</button>
    </form>
  )
}

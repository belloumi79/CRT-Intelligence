import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'
import { localizedName, useCategories, type Category } from '../../lib/useCategories'

export function slugify(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
}

const EMPTY = { name_fr: '', name_en: '', name_ar: '', parent_id: '' }

export default function Categories() {
  const { t, i18n } = useTranslation()
  const { data, error, reload } = useCategories()
  const [form, setForm] = useState(EMPTY)
  const [msg, setMsg] = useState<string | null>(null)

  async function add(e: FormEvent) {
    e.preventDefault()
    const slug = slugify(form.name_fr)
    if (!slug) return
    const { error: err } = await supabase.from('categories').insert({
      slug, name_fr: form.name_fr.trim(), name_en: form.name_en.trim() || null, name_ar: form.name_ar.trim() || null,
      parent_id: form.parent_id || null, sort_order: (data.at(-1)?.sort_order ?? 0) + 10,
    })
    setMsg(err ? err.message : null)
    if (!err) { setForm(EMPTY); void reload() }
  }

  async function setStatus(c: Category, status: Category['status']) {
    const { error: err } = await supabase.from('categories').update({ status }).eq('id', c.id)
    setMsg(err ? err.message : null); void reload()
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t('admin.categories')}</h1>
      <form onSubmit={add} className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <input className="input" placeholder={t('admin.cat.nameFr')} value={form.name_fr} onChange={(e) => setForm({ ...form, name_fr: e.target.value })} required />
        <input className="input" placeholder={t('admin.cat.nameEn')} value={form.name_en} onChange={(e) => setForm({ ...form, name_en: e.target.value })} />
        <input className="input" dir="rtl" placeholder={t('admin.cat.nameAr')} value={form.name_ar} onChange={(e) => setForm({ ...form, name_ar: e.target.value })} />
        <select className="input" value={form.parent_id} onChange={(e) => setForm({ ...form, parent_id: e.target.value })} aria-label={t('admin.cat.parent')}>
          <option value="">{t('admin.cat.parent')} : {t('admin.cat.none')}</option>
          {data.filter((c) => !c.parent_id).map((c) => <option key={c.id} value={c.id}>{localizedName(c, i18n.language)}</option>)}
        </select>
        <button className="btn-primary" type="submit">{t('admin.cat.add')}</button>
      </form>
      {(msg || error) && <p className="text-sm text-red-700">{msg ?? error}</p>}
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-loom text-start text-ink-soft">
            <tr><th className="p-3 text-start">{t('admin.cat.nameFr')}</th><th className="p-3 text-start">{t('admin.cat.slug')}</th><th className="p-3 text-start">{t('admin.cat.status')}</th></tr>
          </thead>
          <tbody>
            {data.map((c) => (
              <tr key={c.id} className="border-t border-warp">
                <td className="p-3">{c.parent_id ? '↳ ' : ''}{localizedName(c, i18n.language)}</td>
                <td className="p-3 font-mono text-xs text-ink-soft">{c.slug}</td>
                <td className="p-3">
                  <select className="input max-w-36" value={c.status} onChange={(e) => void setStatus(c, e.target.value as Category['status'])}>
                    {(['active', 'proposed', 'archived'] as const).map((s) => <option key={s} value={s}>{t(`admin.cat.${s}`)}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

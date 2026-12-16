import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

export interface Category {
  id: string; slug: string; parent_id: string | null
  name_fr: string; name_en: string | null; name_ar: string | null
  status: 'active' | 'proposed' | 'archived'; sort_order: number
}

export function localizedName(c: Pick<Category, 'name_fr' | 'name_en' | 'name_ar'>, lng: string): string {
  if (lng === 'ar' && c.name_ar) return c.name_ar
  if (lng === 'en' && c.name_en) return c.name_en
  return c.name_fr
}

export function useCategories() {
  const [data, setData] = useState<Category[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const reload = useCallback(async () => {
    setLoading(true)
    const { data: rows, error: err } = await supabase.from('categories')
      .select('id,slug,parent_id,name_fr,name_en,name_ar,status,sort_order').order('sort_order')
    setError(err?.message ?? null)
    setData((rows ?? []) as Category[])
    setLoading(false)
  }, [])
  useEffect(() => { void reload() }, [reload])
  return { data, error, loading, reload }
}

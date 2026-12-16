import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

/** true quand la configuration Supabase publique est présente. */
export const supabaseConfigured = Boolean(url && key)

if (key && /service_role|sb_secret_/.test(key)) {
  // Garde-fou : jamais de clé administrative côté navigateur.
  throw new Error('Clé Supabase administrative détectée côté client : refusée.')
}

export const supabase = createClient(url || 'http://localhost:54321', key || 'public-anon-placeholder', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

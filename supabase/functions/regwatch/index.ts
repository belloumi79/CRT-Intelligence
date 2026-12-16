// Edge Function « regwatch » : veille réglementaire et institutionnelle.
// Appelée toutes les heures par pg_cron ; chaque source a ses créneaux (reg_sources).
// Connecteurs : IORT (iort.ts), FTTH et MFCPOLE (wordpress.ts), APII (apii.ts), Tunisia Textile (tunisiatextile.ts).
import { dueNow } from './schedule.ts'
import { db, resetBudget, timeLeft } from './shared.ts'
import { runIort } from './iort.ts'
import { runWordpress } from './wordpress.ts'
import { runApii } from './apii.ts'
import { runTunisiaTextile } from './tunisiatextile.ts'

type Source = { id: string; code: string; base_url: string; config: Record<string, unknown>; consecutive_failures?: number }
const CONNECTORS: Record<string, (s: Source, force: boolean) => Promise<Record<string, unknown>>> = {
  iort: runIort, ftth: runWordpress, mfcpole: runWordpress, apii: runApii, tunisiatextile: runTunisiaTextile,
}

// ---------------------------------------------------------------------
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

/** Lancement manuel depuis l'administration : utilisateur connecté avec le rôle admin ou veille. */
async function manualAllowed(req: Request): Promise<boolean> {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return false
  const { data } = await db.auth.getUser(token)
  if (!data.user) return false
  const { data: roles } = await db.from('user_roles').select('role').eq('user_id', data.user.id).in('role', ['admin', 'veille'])
  return (roles ?? []).length > 0
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  resetBudget()
  const secret = Deno.env.get('COLLECT_SECRET')
  const body = await req.json().catch(() => ({})) as { source?: string; force?: boolean }
  const bySecret = !!secret && req.headers.get('x-collect-secret') === secret
  if (!bySecret && !(body.source && await manualAllowed(req))) return json({ error: 'non autorisé' }, 401)

  const { data: sources } = await db.from('reg_sources').select('*')
  const now = new Date()
  const selected = (sources ?? []).filter((s) => (body.source ? s.code === body.source : s.is_active && dueNow(s, now)) && CONNECTORS[s.code])
  const report: Record<string, unknown> = {}

  for (const s of selected) {
    if (timeLeft() < 60_000) { report[s.code] = { reporte: 'budget de temps épuisé, au prochain passage' }; continue }
    const t0 = Date.now()
    const log = await db.from('reg_scraping_logs').insert({ source_id: s.id }).select('id').single()
    await db.from('reg_sources').update({ last_checked_at: now.toISOString() }).eq('id', s.id)
    try {
      const r = await CONNECTORS[s.code](s, body.force === true) as { found?: number; created?: number; downloaded?: number; processed?: number; errors?: string[] }
      const errors = r.errors ?? []
      await db.from('reg_scraping_logs').update({
        finished_at: new Date().toISOString(), status: errors.length ? 'partiel' : 'succes', documents_found: r.found ?? 0,
        documents_new: r.created ?? 0, documents_downloaded: r.downloaded ?? 0, documents_processed: r.processed ?? 0,
        errors, duration_ms: Date.now() - t0,
      }).eq('id', log.data!.id)
      await db.from('reg_sources').update({ last_success_at: new Date().toISOString(), last_error: errors[0] ?? null, consecutive_failures: 0 }).eq('id', s.id)
      report[s.code] = r
    } catch (e) {
      // Une panne n'est jamais interprétée comme « pas de nouvelle publication » : échec journalisé, nouvel essai au prochain passage
      const msg = (e as Error).message
      await db.from('reg_scraping_logs').update({ finished_at: new Date().toISOString(), status: 'echec', errors: [msg], duration_ms: Date.now() - t0 }).eq('id', log.data!.id)
      await db.from('reg_sources').update({ last_error: msg, consecutive_failures: (s.consecutive_failures ?? 0) + 1 }).eq('id', s.id)
      report[s.code] = { error: msg }
    }
  }
  return json({ ran: selected.map((s) => s.code), report })
})

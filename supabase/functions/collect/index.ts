// Edge Function « collect » : moteur de veille CRT Intelligence.
// Appelée chaque heure par pg_cron (en-tête x-collect-secret).
// 1) traite les collectes manuelles en file ; 2) collecte les sources arrivées à échéance.
// Les documents arrivent au statut « to_review » : rien n'est publié sans validation humaine.
import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  buildRequestUrl, classify, fingerprint, parse, relevance, sanitizeDates, USER_AGENT,
  type CategoryKw, type SourceRow,
} from './lib.ts'

const MAX_JOBS_PER_RUN = 6
/** En dessous de ce seuil, le document reste « collecté » (hors file de relecture). */
const REVIEW_THRESHOLD = 0.4
const FETCH_TIMEOUT_MS = 30_000

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

async function log(jobId: string, level: 'info' | 'warning' | 'error', message: string) {
  await db.from('collection_logs').insert({ job_id: jobId, level, message: message.slice(0, 2000) })
}

async function runJob(jobId: string, source: SourceRow, cats: CategoryKw[]) {
  await db.from('collection_jobs').update({ status: 'running', started_at: new Date().toISOString() }).eq('id', jobId)
  let status: 'success' | 'partial' | 'failed' = 'success'
  let found = 0, created = 0, dup = 0, error: string | null = null
  try {
    const url = buildRequestUrl(source)
    await log(jobId, 'info', `Requête : ${url}`)
    // Clé OpenAlex gratuite (facultative) : jamais écrite dans les journaux
    const oaKey = source.api === 'openalex' ? Deno.env.get('OPENALEX_API_KEY') : undefined
    const res = await fetch(oaKey ? `${url}&api_key=${encodeURIComponent(oaKey)}` : url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json, application/xml, text/xml, */*' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    if (!res.ok) {
      const retry = res.headers.get('retry-after')
      throw new Error(`HTTP ${res.status}${res.status === 429 ? ' (quota de la source atteint' + (retry ? `, réessayer dans ${retry}s` : '') + ')' : ''}`)
    }
    const docs = parse(source, await res.text()).map((d) => sanitizeDates(d))
    found = docs.length

    const byFp = new Map(docs.map((d) => [fingerprint(d), d]))
    const fps = [...byFp.keys()]
    const { data: existing } = await db.from('documents').select('fingerprint').in('fingerprint', fps)
    const known = new Set((existing ?? []).map((r) => r.fingerprint))
    dup = docs.length - (fps.length - known.size)

    for (const [fp, d] of byFp) {
      if (known.has(fp)) continue
      const classes = classify(d, cats)
      const score = relevance(d, classes)
      const { data: ins, error: insErr } = await db.from('documents').insert({
        source_id: source.id, title: d.title.slice(0, 1000), abstract: d.abstract?.slice(0, 20000) ?? null,
        url: d.url, doi: d.doi, authors: d.authors, keywords: d.keywords, published_on: d.published_on,
        language: d.language, doc_type: d.doc_type, access: d.access, license: d.license,
        status: score >= REVIEW_THRESHOLD ? 'to_review' : 'collected', relevance: score, fingerprint: fp,
        metadata: { ...d.metadata, source_name: source.name },
      }).select('id').single()
      if (insErr) {
        if (insErr.code === '23505') { dup++; continue }   // doublon détecté par la base (DOI)
        status = 'partial'; await log(jobId, 'warning', `Insertion refusée « ${d.title.slice(0, 80)} » : ${insErr.message}`); continue
      }
      created++
      if (classes.length) {
        await db.from('document_categories').insert(classes.map((c) => ({ document_id: ins.id, ...c, origin: 'auto' })))
      }
    }
    await log(jobId, 'info', `${found} trouvés, ${created} nouveaux, ${dup} doublons`)
  } catch (e) {
    status = 'failed'; error = e instanceof Error ? e.message : String(e)
    await log(jobId, 'error', error)
  }
  const now = new Date().toISOString()
  await db.from('collection_jobs').update({
    status, finished_at: now, items_found: found, items_new: created, items_duplicate: dup, error,
  }).eq('id', jobId)
  // En cas d'échec, nouvelle tentative au passage horaire suivant plutôt qu'après l'intervalle complet
  const checked = status === 'failed'
    ? new Date(Date.now() - (source as SourceRow & { check_interval_minutes: number }).check_interval_minutes * 60_000 + 55 * 60_000).toISOString()
    : now
  await db.from('sources').update({ last_checked_at: checked, last_status: status }).eq('id', source.id)
  return { source: source.name, status, found, created, dup, error }
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('COLLECT_SECRET')
  if (!secret || req.headers.get('x-collect-secret') !== secret) {
    return new Response(JSON.stringify({ error: 'non autorisé' }), { status: 401 })
  }

  const { data: catRows } = await db.from('categories').select('id, keywords').eq('status', 'active')
  const cats = (catRows ?? []) as CategoryKw[]
  const cols = 'id, name, kind, api, url, query, language, active, check_interval_minutes, last_checked_at'
  const results = []

  // 1) Collectes manuelles demandées depuis l'administration
  const { data: queued } = await db.from('collection_jobs')
    .select(`id, sources(${cols})`).eq('status', 'queued').order('created_at').limit(MAX_JOBS_PER_RUN)
  const done = new Set<string>()
  for (const job of queued ?? []) {
    const src = job.sources as unknown as SourceRow & { active: boolean } | null
    if (!src || !src.active || done.has(src.id)) {
      await db.from('collection_jobs').update({ status: 'failed', error: 'Source absente, inactive ou déjà traitée', finished_at: new Date().toISOString() }).eq('id', job.id)
      continue
    }
    done.add(src.id)
    results.push(await runJob(job.id, src, cats))
  }

  // 2) Sources arrivées à échéance
  const { data: sources } = await db.from('sources').select(cols).eq('active', true).in('kind', ['rss', 'api'])
    .order('last_checked_at', { ascending: true, nullsFirst: true })
  const now = Date.now()
  for (const s of sources ?? []) {
    if (results.length >= MAX_JOBS_PER_RUN) break
    if (done.has(s.id)) continue
    const last = s.last_checked_at ? new Date(s.last_checked_at).getTime() : 0
    if (now - last < s.check_interval_minutes * 60_000) continue
    const { data: job } = await db.from('collection_jobs')
      .insert({ source_id: s.id, trigger: 'scheduled', status: 'queued', requested_by: null }).select('id').single()
    if (job) results.push(await runJob(job.id, s as SourceRow, cats))
  }

  return new Response(JSON.stringify({ ran: results.length, results }), { headers: { 'Content-Type': 'application/json' } })
})

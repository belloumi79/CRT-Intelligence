// Edge Function « regwatch » : veille réglementaire et institutionnelle.
// Connecteur IORT (Journal officiel) : détection de la nouvelle édition, archivage du PDF,
// sommaire complet, téléchargement et extraction des textes potentiellement pertinents,
// classification textile, analyse IA (Workers AI gratuit) à valider par un expert.
// Appelée toutes les heures par pg_cron ; chaque source a ses créneaux (reg_sources).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { extractText, getDocumentProxy } from 'npm:unpdf@0.12.1'
import {
  ANALYSIS_PROMPT, classify, formAction, mixedDecode, normalizeText, pageFromText, parseAnalysis,
  parseIortLatest, parseTitle, sha256Hex, stripTags, type IortLatest,
} from './lib.ts'
import { dueNow } from './schedule.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const UA = 'Mozilla/5.0 (compatible; CRT-Intelligence-veille/1.0; CETTEX Tunisie; +https://crt-intelligence.pages.dev)'
const IORT_HOST = 'http://www.iort.gov.tn'
const IORT_ENTRY = `${IORT_HOST}/WD120AWP/WD120Awp.exe/CONNECT/SITEIORT`
const MAX_TEXTS_PER_RUN = 8   // reste sous la limite de 150 s ; la suite au passage suivant
const MAX_AI_PER_RUN = 6
const DELAY_MS = 1200
const AI_MODEL = '@cf/google/gemma-4-26b-a4b-it'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

interface Resp { bytes: Uint8Array; type: string; status: number }
async function http(url: string, form?: Record<string, string>): Promise<Resp> {
  const res = await fetch(url, {
    method: form ? 'POST' : 'GET',
    headers: { 'User-Agent': UA, ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) },
    body: form ? new URLSearchParams(form).toString() : undefined,
    signal: AbortSignal.timeout(45_000),
  })
  return { bytes: new Uint8Array(await res.arrayBuffer()), type: res.headers.get('content-type') ?? '', status: res.status }
}
const click = (action: string, button: string, extra: Record<string, string> = {}) =>
  http(IORT_HOST + action, { WD_BUTTON_CLICK_: button, WD_ACTION_: '', A12: '1', A12_DEB: '1', _A12_OCC: '1', ...extra })

/** Ouvre une session IORT et renvoie la page « Dernier journal paru » (fr ou ar). */
async function openLatest(lang: 'fr' | 'ar'): Promise<{ html: string; action: string; latest: IortLatest }> {
  const home = await http(IORT_ENTRY)
  if (home.status !== 200) throw new Error(`IORT inaccessible (HTTP ${home.status})`)
  let html = mixedDecode(home.bytes)
  let action = formAction(html)
  if (!action) throw new Error('Structure IORT modifiée : formulaire principal introuvable')
  if (lang === 'fr') {
    await sleep(DELAY_MS)
    html = mixedDecode((await click(action, 'M32')).bytes)
    action = formAction(html)
    if (!action || !/Dernier Journal Officiel/i.test(html)) throw new Error('Structure IORT modifiée : version française introuvable')
  }
  await sleep(DELAY_MS)
  html = mixedDecode((await click(action, 'A5')).bytes)
  const latest = parseIortLatest(html)
  const a = formAction(html)
  if (!latest || !a) throw new Error('Structure IORT modifiée : numéro ou date du dernier JORT introuvable')
  if (latest.items.length === 0 || latest.items.length !== latest.occurrences) {
    throw new Error(`Structure IORT modifiée : sommaire incomplet (${latest.items.length}/${latest.occurrences} textes)`)
  }
  return { html, action: a, latest }
}

function isPdf(r: Resp) { return r.type.includes('pdf') && r.bytes.length > 1000 && new TextDecoder().decode(r.bytes.subarray(0, 5)) === '%PDF-' }

async function pdfText(bytes: Uint8Array): Promise<{ pages: number; text: string }> {
  const pdf = await getDocumentProxy(bytes.slice())
  const { totalPages, text } = await extractText(pdf, { mergePages: true })
  return { pages: totalPages, text: normalizeText(Array.isArray(text) ? text.join('\n') : text) }
}

async function store(path: string, bytes: Uint8Array, type = 'application/pdf') {
  const { error } = await db.storage.from('regulatory').upload(path, bytes, { contentType: type, upsert: true })
  if (error) throw new Error(`Stockage : ${error.message}`)
}

// ---------------------------------------------------------------------
// Analyse IA (facultative : la collecte fonctionne sans elle)
// ---------------------------------------------------------------------
async function analyze(articleId: string, title: string, text: string): Promise<{ relevance: string } | 'skip' | string> {
  const account = Deno.env.get('CF_ACCOUNT_ID'), token = Deno.env.get('CF_AI_TOKEN')
  if (!account || !token) return 'skip'
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${AI_MODEL}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'system', content: ANALYSIS_PROMPT }, { role: 'user', content: `INTITULÉ : ${title}\n\nTEXTE OFFICIEL (page du JORT) :\n${text.slice(0, 9000)}` }],
      max_tokens: 1800, temperature: 0.1, chat_template_kwargs: { enable_thinking: false },
    }),
    signal: AbortSignal.timeout(90_000),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || !json.success) return `IA indisponible (${res.status})`
  const content: string | undefined = json.result?.response ?? json.result?.choices?.[0]?.message?.content
  const a = parseAnalysis(content, `${title}\n${text}`)
  if (!a) return 'réponse IA illisible'
  const { error } = await db.from('reg_analyses').insert({
    article_id: articleId, relevance_level: a.relevance, official_excerpt: a.official_excerpt || null, ai_summary: a.summary || null,
    impact_analysis: a.impact || null, affected_subsectors: a.subsectors, regulatory_domains: a.domains,
    affected_companies: a.affected_companies || null, obligations: a.obligations, deadlines: a.deadlines,
    points_to_validate: a.to_validate, ai_model: AI_MODEL, ai_raw: { content, direct_textile: a.direct_textile },
  })
  return error ? error.message : { relevance: a.relevance }
}

async function alertTeam(articleId: string, level: 'importante' | 'moyenne', title: string, message: string) {
  // Une seule alerte par texte (contrainte unique) : pas de notification en double
  const { data, error } = await db.from('reg_alerts').insert({ article_id: articleId, alert_level: level, title, message }).select('id').maybeSingle()
  if (error || !data || level !== 'importante') return
  const { data: users } = await db.from('user_roles').select('user_id').in('role', ['admin', 'expert', 'veille', 'direction'])
  const ids = [...new Set((users ?? []).map((u) => u.user_id as string))]
  if (ids.length) {
    await db.from('notifications').insert(ids.map((user_id) => ({
      user_id, kind: 'reg_alert', title: `JORT : ${title.slice(0, 140)}`, body: message.slice(0, 500), link: '/admin/reglementaire',
    })))
  }
}

// ---------------------------------------------------------------------
// Connecteur IORT
// ---------------------------------------------------------------------
async function runIort(source: { id: string }, force: boolean) {
  const stats = { found: 0, created: 0, downloaded: 0, processed: 0, errors: [] as string[] }
  const fr = await openLatest('fr')
  const { number, date } = fr.latest
  const year = date.slice(0, 4)
  const ref = `jort:${year}:${number}`
  stats.found = fr.latest.items.length

  const { data: existing } = await db.from('reg_documents').select('id, processing_status, storage_path')
    .eq('source_id', source.id).eq('source_ref', ref).maybeSingle()
  const complete = existing && existing.storage_path && ['classe', 'analyse'].includes(existing.processing_status)
  if (complete && !force) {
    // Édition déjà traitée : on termine les textes restants éventuels
    const pending = await processTexts(existing.id, fr, stats, year, number)
    return { ...stats, edition: ref, status: 'deja_connue', pending }
  }

  // 1. PDF officiel de l'édition (archivé sans modification)
  await sleep(DELAY_MS)
  const pdf = await click(fr.action, 'A7', { _A12_OCC: String(fr.latest.occurrences) })
  let docId = existing?.id as string | undefined
  let storagePath: string | null = existing?.storage_path ?? null
  let hash: string | null = null
  if (isPdf(pdf)) {
    hash = await sha256Hex(pdf.bytes)
    storagePath = `iort/${year}/JORT-${year}-${number.padStart(3, '0')}-${date}-fr.pdf`
    await store(storagePath, pdf.bytes)
    stats.downloaded++
  } else {
    stats.errors.push(`PDF de l'édition non obtenu (type ${pdf.type}, ${pdf.bytes.length} octets)`)
  }
  const row = {
    source_id: source.id, source_ref: ref, kind: 'edition', title: `Journal officiel de la République tunisienne n° ${number} du ${date.split('-').reverse().join('/')}`,
    document_type: 'JORT (lois, décrets, arrêtés et avis)', publication_number: number, publication_date: date,
    original_url: IORT_ENTRY, storage_path: storagePath, mime_type: storagePath ? 'application/pdf' : null,
    size_bytes: storagePath ? pdf.bytes.length : null, original_language: 'fr', content_hash: hash,
    last_checked_at: new Date().toISOString(), processing_status: storagePath ? 'telecharge' : 'erreur',
    processing_error: storagePath ? null : stats.errors.at(-1), metadata: { texts: fr.latest.items.length, edition_ar_disponible: true },
  }
  const up = await db.from('reg_documents').upsert(row, { onConflict: 'source_id,source_ref' }).select('id').single()
  if (up.error) throw new Error(`Enregistrement de l'édition : ${up.error.message}`)
  docId = up.data.id
  if (!existing) stats.created++

  // 3. Sommaire complet : un enregistrement par texte, classé sur son intitulé
  const articles = fr.latest.items.map((it) => {
    const p = parseTitle(it.title); const c = classify(it.title, '', it.section ?? '')
    return {
      document_id: docId, position: it.position, section: it.section, text_type: p.type, text_number: p.number, text_date: p.date,
      title: it.title, relevance_score: c.score, relevance_level: c.level,
      matched_keywords: c.keywords, domains: c.domains, subsectors: c.subsectors, processing_status: 'classe',
    }
  })
  const ins = await db.from('reg_articles').upsert(articles, { onConflict: 'document_id,position', ignoreDuplicates: true })
  if (ins.error) throw new Error(`Enregistrement du sommaire : ${ins.error.message}`)
  await db.from('reg_documents').update({ processing_status: 'classe' }).eq('id', docId)

  const pending = await processTexts(docId!, fr, stats, year, number)

  // 4. Intitulés arabes (même sommaire, même ordre), après les téléchargements :
  //    ouvrir une seconde session IORT plus tôt invalide parfois la première.
  try {
    const ar = await openLatest('ar')
    if (ar.latest.number === number && ar.latest.items.length === fr.latest.items.length) {
      for (const it of ar.latest.items) await db.from('reg_articles').update({ title_ar: it.title }).eq('document_id', docId).eq('position', it.position)
    } else stats.errors.push('Sommaire arabe non aligné sur le sommaire français')
  } catch (e) { stats.errors.push(`Sommaire arabe : ${(e as Error).message}`) }
  return { ...stats, edition: ref, status: existing ? 'retraitee' : 'nouvelle', pending }
}

/** Télécharge, extrait et analyse les textes potentiellement pertinents (par lots). */
async function processTexts(docId: string, fr: { action: string; latest: IortLatest }, stats: { downloaded: number; processed: number; errors: string[] }, year: string, number: string) {
  const { data: todo } = await db.from('reg_articles').select('id, position, title, section')
    .eq('document_id', docId).eq('processing_status', 'classe').neq('relevance_level', 'aucune')
    .order('relevance_score', { ascending: false }).limit(MAX_TEXTS_PER_RUN)
  let ai = 0
  for (const a of todo ?? []) {
    try {
      await sleep(DELAY_MS)
      const r = await click(fr.action, 'A6', { A12: String(a.position), _A12_OCC: String(fr.latest.occurrences) })
      if (!isPdf(r)) {
        const snippet = stripTags(mixedDecode(r.bytes.subarray(0, 4000))).slice(0, 160)
        throw new Error(`PDF du texte ${a.position} non obtenu (HTTP ${r.status}, ${r.type}, ${r.bytes.length} o : ${snippet})`)
      }
      const hash = await sha256Hex(r.bytes)
      const { pages, text } = await pdfText(r.bytes)
      const page = pageFromText(text)
      const path = `iort/${year}/textes/JORT-${year}-${number.padStart(3, '0')}-t${String(a.position).padStart(3, '0')}${page ? `-p${page}` : ''}.pdf`
      await store(path, r.bytes)
      stats.downloaded++
      const ocr = text.replace(/\s/g, '').length < 200   // page numérisée : OCR nécessaire
      const c = classify(a.title, text, a.section ?? '')
      await db.from('reg_articles').update({
        storage_path: path, content_hash: hash, page_number: page, original_text: ocr ? null : text,
        relevance_score: c.score, relevance_level: c.level, matched_keywords: c.keywords, domains: c.domains, subsectors: c.subsectors,
        processing_status: ocr ? 'ocr_requis' : 'extrait',
      }).eq('id', a.id)
      stats.processed++
      if (!ocr && ['elevee', 'moyenne'].includes(c.level) && ai < MAX_AI_PER_RUN) {
        ai++
        const res = await analyze(a.id, a.title, text)
        // Niveau retenu pour l'alerte : celui de l'analyse IA quand elle existe (second filtre), sinon celui des mots-clés
        let level: string = c.level
        if (typeof res === 'object') { level = res.relevance; await db.from('reg_articles').update({ processing_status: 'analyse' }).eq('id', a.id) }
        else if (res !== 'skip') stats.errors.push(`Analyse IA texte ${a.position} : ${res}`)
        if (level === 'elevee' || level === 'moyenne') {
          await alertTeam(a.id, level === 'elevee' ? 'importante' : 'moyenne', a.title,
            `JORT n° ${number}${page ? `, page ${page}` : ''}. Pertinence ${level} (${c.subsectors.concat(c.domains).join(', ')}). Analyse à valider par un expert.`)
        }
      }
      void pages
    } catch (e) {
      stats.errors.push((e as Error).message)
      await db.from('reg_articles').update({ processing_status: 'erreur' }).eq('id', a.id)
    }
  }
  const { count } = await db.from('reg_articles').select('id', { count: 'exact', head: true })
    .eq('document_id', docId).eq('processing_status', 'classe').neq('relevance_level', 'aucune')
  return count ?? 0
}

const CONNECTORS: Record<string, (s: { id: string }, force: boolean) => Promise<Record<string, unknown>>> = { iort: runIort }

// ---------------------------------------------------------------------
Deno.serve(async (req) => {
  const secret = Deno.env.get('COLLECT_SECRET')
  if (!secret || req.headers.get('x-collect-secret') !== secret) return new Response(JSON.stringify({ error: 'non autorisé' }), { status: 401 })
  const body = await req.json().catch(() => ({})) as { source?: string; force?: boolean }

  const { data: sources } = await db.from('reg_sources').select('*').eq('is_active', true)
  const now = new Date()
  const selected = (sources ?? []).filter((s) => (body.source ? s.code === body.source : dueNow(s, now)) && CONNECTORS[s.code])
  const report: Record<string, unknown> = {}

  for (const s of selected) {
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
  return new Response(JSON.stringify({ ran: selected.map((s) => s.code), report }), { headers: { 'Content-Type': 'application/json' } })
})

// Chaîne commune des publications institutionnelles (APII, FTTH, MFCPOLE, Tunisia Textile) :
// enregistrement, détection des doublons et des modifications, pièces jointes PDF, classification, analyse IA, alertes.
import { classify, sha256Hex } from './lib.ts'
import { alertTeam, analyze, db, http, isPdf, pdfText, sleep, store, timeLeft } from './shared.ts'

export interface Stats { found: number; created: number; updated: number; downloaded: number; processed: number; errors: string[] }
export const newStats = (): Stats => ({ found: 0, created: 0, updated: 0, downloaded: 0, processed: 0, errors: [] })

export interface Publication {
  ref: string                 // identifiant stable côté source
  title: string
  url: string                 // page d'origine
  date: string | null         // AAAA-MM-JJ si publiée par la source
  text: string                // contenu ou extrait public
  type: string                // rubrique (actualité, appel à projets…)
  pdfs: { url: string; title: string }[]
  language?: 'fr' | 'ar' | 'en' | 'mixte'
  modified?: string | null    // date de modification annoncée par la source
}

export interface Ctx { sourceId: string; code: string; label: string; sector: boolean; baseline: boolean; alertsAllowed: boolean }

const MAX_PDF_BYTES = 8 * 1024 * 1024   // au-delà, archivage seul hors Edge (limite mémoire)
const RECENT_DAYS = 120

/** Première collecte d'une source : l'historique est enregistré sans alerte ni téléchargement massif. */
export async function isFirstRun(sourceId: string): Promise<boolean> {
  const { count } = await db.from('reg_documents').select('id', { count: 'exact', head: true }).eq('source_id', sourceId)
  return (count ?? 0) === 0
}

// Sans date publiée (APII), l'historique de la première collecte est traité comme ancien
const recent = (d: string | null) => !!d && Date.now() - new Date(d).getTime() < RECENT_DAYS * 86_400_000

/** Enregistre ou met à jour une publication ; renvoie l'identifiant de son texte (reg_articles) si elle est nouvelle ou modifiée. */
export async function upsertPublication(ctx: Ctx, p: Publication, stats: Stats): Promise<{ articleId: string; isNew: boolean } | null> {
  const hash = await sha256Hex(new TextEncoder().encode(`${p.title}\n${p.text}`))
  const { data: ex } = await db.from('reg_documents').select('id, metadata, title').eq('source_id', ctx.sourceId).eq('source_ref', p.ref).maybeSingle()
  const meta = (ex?.metadata ?? {}) as Record<string, unknown>
  if (ex && meta.text_hash === hash) {
    await db.from('reg_documents').update({ last_checked_at: new Date().toISOString() }).eq('id', ex.id)
    return null
  }
  const history = Array.isArray(meta.history) ? meta.history as unknown[] : []
  if (ex) history.push({ title: ex.title, text_hash: meta.text_hash, changed_at: new Date().toISOString() })
  const baselineOld = ctx.baseline && !recent(p.date)
  const row = {
    source_id: ctx.sourceId, source_ref: p.ref, kind: 'publication', title: p.title.slice(0, 500), document_type: p.type,
    publication_date: p.date, original_url: p.url, original_language: p.language ?? 'fr', extracted_text: p.text.slice(0, 50000),
    last_checked_at: new Date().toISOString(), processing_status: 'classe',
    metadata: { ...meta, text_hash: hash, modified: p.modified ?? null, pdfs: p.pdfs, history: history.slice(-10), baseline: baselineOld },
  }
  const up = await db.from('reg_documents').upsert(row, { onConflict: 'source_id,source_ref' }).select('id').single()
  if (up.error) { stats.errors.push(`${p.ref} : ${up.error.message}`); return null }
  ex ? stats.updated++ : stats.created++

  const c = classify(p.title, p.text, '', { sector: ctx.sector })
  const art = await db.from('reg_articles').upsert({
    document_id: up.data.id, position: 1, section: p.type, title: p.title.slice(0, 1000), original_text: p.text.slice(0, 50000),
    relevance_score: c.score, relevance_level: c.level, matched_keywords: c.keywords, domains: c.domains, subsectors: c.subsectors,
    processing_status: 'classe',
  }, { onConflict: 'document_id,position' }).select('id').single()
  if (art.error) { stats.errors.push(`${p.ref} : ${art.error.message}`); return null }

  // Pièces jointes PDF : enregistrées « découvertes » ; téléchargées si récentes (pas l'historique complet)
  for (const pdf of p.pdfs) {
    await db.from('reg_documents').upsert({
      source_id: ctx.sourceId, source_ref: `pdf:${pdf.url}`, kind: 'piece_jointe', title: (pdf.title || p.title).slice(0, 500),
      publication_date: p.date, original_url: pdf.url, processing_status: 'decouvert',
      metadata: { parent: p.ref, parent_article: art.data.id, baseline: baselineOld },
    }, { onConflict: 'source_id,source_ref', ignoreDuplicates: true })
  }
  return { articleId: art.data.id, isNew: !ex }
}

/** Télécharge et extrait les PDF en attente (hors historique de la première collecte). */
export async function processPendingPdfs(ctx: Ctx, stats: Stats, limit = 5) {
  const { data: todo } = await db.from('reg_documents').select('id, original_url, title, publication_date, metadata')
    .eq('source_id', ctx.sourceId).eq('kind', 'piece_jointe').eq('processing_status', 'decouvert')
    .not('metadata->>baseline', 'eq', 'true').order('first_seen_at', { ascending: false }).limit(limit)
  for (const d of todo ?? []) {
    if (timeLeft() < 30_000) break
    try {
      await sleep(800)
      const r = await http(d.original_url)
      if (r.status !== 200) throw new Error(`HTTP ${r.status}`)
      if (r.bytes.length > MAX_PDF_BYTES) throw new Error(`fichier trop volumineux (${r.bytes.length} o)`)
      if (!isPdf(r)) throw new Error('fichier non PDF ou corrompu')
      const hash = await sha256Hex(r.bytes)
      const { data: dup } = await db.from('reg_documents').select('id').eq('content_hash', hash).maybeSingle()
      if (dup) {
        await db.from('reg_documents').update({ processing_status: 'classe', processing_error: 'doublon (même empreinte SHA-256)', metadata: { ...d.metadata, duplicate_of: dup.id } }).eq('id', d.id)
        continue
      }
      const year = (d.publication_date ?? new Date().toISOString()).slice(0, 4)
      const name = decodeURIComponent(new URL(d.original_url).pathname.split('/').pop() ?? 'document.pdf').replace(/[^\w.-]+/g, '_').slice(0, 120)
      const path = `${ctx.code}/${year}/${hash.slice(0, 8)}-${name}`
      await store(path, r.bytes)
      stats.downloaded++
      let text = '', pages = 0, status = 'extrait', err: string | null = null
      try { ({ text, pages } = await pdfText(r.bytes, r.bytes.length > 3_000_000 ? 8 : 20)) } catch (e) { status = 'erreur'; err = `extraction : ${(e as Error).message}` }
      if (status === 'extrait' && text.replace(/\s/g, '').length < 200) status = 'ocr_requis'
      await db.from('reg_documents').update({
        storage_path: path, mime_type: 'application/pdf', size_bytes: r.bytes.length, content_hash: hash, extracted_text: text.slice(0, 100000) || null,
        processing_status: status, processing_error: err, metadata: { ...d.metadata, pages, last_modified: r.headers.get('last-modified') },
      }).eq('id', d.id)
      stats.processed++
      // Le texte du PDF enrichit la classification de la publication parente
      const parent = (d.metadata as Record<string, string>)?.parent_article
      if (parent && text) {
        const { data: a } = await db.from('reg_articles').select('title, original_text').eq('id', parent).single()
        if (a) {
          const c = classify(a.title, `${a.original_text ?? ''}\n${text}`, '', { sector: ctx.sector })
          await db.from('reg_articles').update({ relevance_score: c.score, relevance_level: c.level, matched_keywords: c.keywords, domains: c.domains, subsectors: c.subsectors, storage_path: path }).eq('id', parent)
        }
      }
    } catch (e) {
      stats.errors.push(`PDF ${d.original_url} : ${(e as Error).message}`)
      await db.from('reg_documents').update({ processing_status: 'erreur', processing_error: (e as Error).message }).eq('id', d.id)
    }
  }
}

/** Analyse IA et alerte pour les publications nouvelles et pertinentes (jamais pour l'historique initial). */
export async function analyzeNew(ctx: Ctx, items: { articleId: string; title: string; text: string }[], stats: Stats, limit = 4) {
  let n = 0
  for (const it of items) {
    if (n >= limit || timeLeft() < 30_000) break
    const { data: a } = await db.from('reg_articles').select('relevance_level, domains, subsectors').eq('id', it.articleId).single()
    if (!a || !['elevee', 'moyenne'].includes(a.relevance_level)) continue
    n++
    const res = await analyze(it.articleId, it.title, it.text, 'publication')
    let level: string = a.relevance_level
    if (typeof res === 'object') {
      // Niveau d'alerte : le plus prudent des deux avis (mots-clés, IA)
      const rank = ['aucune', 'faible', 'moyenne', 'elevee']
      level = rank[Math.min(rank.indexOf(res.relevance), rank.indexOf(a.relevance_level))] ?? 'faible'
      await db.from('reg_articles').update({ processing_status: 'analyse' }).eq('id', it.articleId)
    } else if (res !== 'skip') stats.errors.push(`Analyse IA : ${res}`)
    if (ctx.alertsAllowed && (level === 'elevee' || level === 'moyenne')) {
      await alertTeam(it.articleId, level === 'elevee' ? 'importante' : 'moyenne', it.title,
        `${ctx.label}. Pertinence ${level} (${[...a.subsectors, ...a.domains].join(', ')}). Analyse à valider.`, ctx.label)
    }
  }
}

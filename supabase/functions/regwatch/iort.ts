// Connecteur IORT (Journal officiel de la République tunisienne) — site WebDev.
import { classify, formAction, mixedDecode, pageFromText, parseIortLatest, parseTitle, sha256Hex, stripTags, type IortLatest } from './lib.ts'
import { alertTeam, analyze, db, http, isPdf, pdfText, sleep, store, timeLeft, type Resp } from './shared.ts'

const IORT_HOST = 'http://www.iort.gov.tn'
const IORT_ENTRY = `${IORT_HOST}/WD120AWP/WD120Awp.exe/CONNECT/SITEIORT`
const MAX_TEXTS_PER_RUN = 8   // reste sous la limite de 150 s ; la suite au passage suivant
const MAX_AI_PER_RUN = 6
const DELAY_MS = 1200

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

// ---------------------------------------------------------------------
// Connecteur IORT
// ---------------------------------------------------------------------
export async function runIort(source: { id: string }, force: boolean) {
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


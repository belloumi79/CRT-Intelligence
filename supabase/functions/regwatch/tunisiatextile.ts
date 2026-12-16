// Connecteur Tunisia Textile : listes HTML (actualités, infothèque, agenda, appels d'offres), pas de flux ni de PDF constatés.
import { mixedDecode, parseTtList, ttDescription } from './lib.ts'
import { db, http, sleep, timeLeft } from './shared.ts'
import { analyzeNew, isFirstRun, newStats, upsertPublication, type Ctx } from './pubs.ts'

const BASE = 'http://www.tunisiatextile.com.tn/fr/pub/'
export const TT_PAGES = [
  { path: 'actualites-1/4', type: 'Actualités' },
  { path: 'infotheque/5', type: 'Infothèque' },
  { path: 'agenda/6', type: 'Agenda' },
  { path: 'appels-d-offres/38', type: 'Appels d\'offres' },
]

export async function runTunisiaTextile(source: { id: string; code: string }, _force: boolean) {
  const stats = newStats()
  const first = await isFirstRun(source.id)
  const ctx: Ctx = { sourceId: source.id, code: 'tunisiatextile', label: 'Tunisia Textile', sector: true, baseline: first, alertsAllowed: !first }
  const { data: known } = await db.from('reg_documents').select('source_ref').eq('source_id', source.id)
  const knownRefs = new Set((known ?? []).map((k) => k.source_ref as string))
  let reached = 0, items = 0
  const fresh: { articleId: string; title: string; text: string }[] = []
  for (const p of TT_PAGES) {
    const r = await http(BASE + p.path).catch((e) => ({ status: 0, bytes: new Uint8Array(), error: (e as Error).message }))
    if (r.status !== 200) { stats.errors.push(`${p.type} : ${'error' in r ? r.error : `HTTP ${r.status}`}`); await sleep(1500); continue }
    if (false) { stats.errors.push(`${p.type} : HTTP ${r.status}`); continue }
    reached++
    const list = parseTtList(mixedDecode(r.bytes))
    items += list.length
    for (const it of list) {
      stats.found++
      let text = it.excerpt
      // Page de détail lue seulement pour une publication récente (texte complet public)
      if (knownRefs.has(`tt:${it.id}`)) continue   // déjà connue : pas de nouvelle requête vers le site
      if (!first && timeLeft() > 40_000) {
        await sleep(700)
        const d = await http(it.url).catch(() => ({ status: 0, bytes: new Uint8Array() }))
        if (d.status === 200) text = ttDescription(mixedDecode(d.bytes)) || text
      }
      const res = await upsertPublication(ctx, { ref: `tt:${it.id}`, title: it.title, url: it.url, date: it.date, text, type: p.type, pdfs: [] }, stats)
      if (res) fresh.push({ articleId: res.articleId, title: it.title, text })
    }
    await sleep(700)
  }
  if (reached === 0) throw new Error('Tunisia Textile inaccessible')
  if (items === 0) throw new Error('Structure Tunisia Textile modifiée : aucune publication lue')
  if (!first) await analyzeNew(ctx, fresh, stats)
  return { ...stats, premiere_collecte: first }
}

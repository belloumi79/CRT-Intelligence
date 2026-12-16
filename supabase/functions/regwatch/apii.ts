// Connecteur APII (portail de l'industrie tunisienne) : pages ASP statiques, sans dates ni flux.
// Nouveauté = nouvel encadré d'actualité ou nouveau lien PDF ; les liens communs à toutes les pages (menus) sont ignorés.
import { commonUrls, mixedDecode, parseApiiPage, sha256Hex, type Link } from './lib.ts'
import { http, sleep } from './shared.ts'
import { analyzeNew, isFirstRun, newStats, processPendingPdfs, upsertPublication, type Ctx } from './pubs.ts'

const BASE = 'https://www.tunisieindustrie.nat.tn/fr/'
// Rubriques vérifiées le 16/12/2026
export const APII_PAGES: { path: string; type: string }[] = [
  { path: 'allnews.asp', type: 'Actualités' },
  { path: 'doc.asp?mcat=3&mrub=23', type: 'Bulletin de conjoncture' },
  { path: 'doc.asp?mcat=3&mrub=187', type: 'Courrier de l\'industrie' },
  { path: 'doc.asp?mcat=13&mrub=219', type: 'Notes sectorielles' },
  { path: 'doc.asp?mcat=13&mrub=195', type: 'Monographies sectorielles' },
  { path: 'doc.asp?mcat=13&mrub=140', type: 'Études industrielles' },
  { path: 'doc.asp?mcat=4&mrub=191', type: 'Publications de l\'APII' },
  { path: 'doc.asp?mcat=12&mrub=215', type: 'Incitations' },
]

export async function runApii(source: { id: string; code: string }, _force: boolean) {
  const stats = newStats()
  const first = await isFirstRun(source.id)
  const ctx: Ctx = { sourceId: source.id, code: 'apii', label: 'APII', sector: false, baseline: first, alertsAllowed: !first }

  const pages: { type: string; url: string; parsed: ReturnType<typeof parseApiiPage> }[] = []
  for (const p of APII_PAGES) {
    const url = BASE + p.path
    const r = await http(url).catch((e) => ({ status: 0, bytes: new Uint8Array(), error: (e as Error).message }))
    if (r.status !== 200) { stats.errors.push(`${p.type} : ${'error' in r ? r.error : `HTTP ${r.status}`}`); continue }
    pages.push({ type: p.type, url, parsed: parseApiiPage(mixedDecode(r.bytes), url) })
    await sleep(700)
  }
  if (pages.length === 0) throw new Error('APII inaccessible')
  if (!pages.some((p) => p.parsed.news.length > 0)) throw new Error('Structure APII modifiée : aucune actualité trouvée sur allnews.asp')
  const common = commonUrls(pages.map((p) => p.parsed.pdfs))

  const fresh: { articleId: string; title: string; text: string }[] = []
  for (const pg of pages) {
    for (const n of pg.parsed.news) {
      stats.found++
      const id = (await sha256Hex(new TextEncoder().encode(n.title))).slice(0, 16)
      const pdfs = n.links.filter((l) => /\.pdf($|\?)/i.test(l.url))
      const res = await upsertPublication(ctx, { ref: `news:${id}`, title: n.title, url: pg.url, date: null, text: n.text, type: pg.type, pdfs }, stats)
      if (res) fresh.push({ articleId: res.articleId, title: n.title, text: n.text })
    }
    if (pg.type === 'Actualités') continue   // les PDF des actualités sont rattachés à leur encadré
    for (const l of pg.parsed.pdfs.filter((x: Link) => !common.has(x.url))) {
      stats.found++
      const res = await upsertPublication(ctx, { ref: `doc:${l.url}`, title: l.title, url: l.url, date: null, text: l.title, type: pg.type, pdfs: [l] }, stats)
      if (res) fresh.push({ articleId: res.articleId, title: l.title, text: l.title })
    }
  }
  await processPendingPdfs(ctx, stats)
  if (!first) await analyzeNew(ctx, fresh, stats)
  return { ...stats, premiere_collecte: first }
}

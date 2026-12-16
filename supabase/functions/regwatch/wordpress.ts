// Connecteur WordPress (FTTH, MFCPOLE) : API REST publique /wp-json/wp/v2 (flux RSS équivalent).
// Requêtes conditionnelles : seules les publications modifiées depuis la dernière réussite sont demandées.
import { decodeEntities, extractLinks, isPdfUrl, stripTags } from './lib.ts'
import { db, http } from './shared.ts'
import { analyzeNew, isFirstRun, newStats, processPendingPdfs, upsertPublication, type Ctx } from './pubs.ts'

interface WpPost { id: number; date_gmt: string; modified_gmt: string; link: string; title: { rendered: string }; content: { rendered: string }; categories: number[] }
const LABELS: Record<string, string> = { ftth: 'FTTH', mfcpole: 'MFCPOLE' }

export async function runWordpress(source: { id: string; code: string; base_url: string; last_success_at?: string | null }, force: boolean) {
  const stats = newStats()
  const base = source.base_url.replace(/\/$/, '')
  const first = await isFirstRun(source.id)
  const ctx: Ctx = { sourceId: source.id, code: source.code, label: LABELS[source.code] ?? source.code, sector: true, baseline: first, alertsAllowed: !first }

  // Rubriques (catégories)
  const cr = await http(`${base}/wp-json/wp/v2/categories?per_page=100&_fields=id,name`)
  if (cr.status !== 200) throw new Error(`API WordPress inaccessible (catégories : HTTP ${cr.status})`)
  const cats = new Map<number, string>((JSON.parse(new TextDecoder().decode(cr.bytes)) as { id: number; name: string }[]).map((c) => [c.id, decodeEntities(c.name)]))

  const since = !first && !force && source.last_success_at
    ? new Date(new Date(source.last_success_at).getTime() - 2 * 86_400_000).toISOString().slice(0, 19) : null
  const fields = '_fields=id,date_gmt,modified_gmt,link,title,content,categories'
  const posts: WpPost[] = []
  for (let page = 1; page <= (first ? 5 : 2); page++) {
    const url = `${base}/wp-json/wp/v2/posts?per_page=50&page=${page}&orderby=modified&order=desc&${fields}${since ? `&modified_after=${since}` : ''}`
    const r = await http(url)
    if (r.status === 400 && page > 1) break   // au-delà de la dernière page
    if (r.status !== 200) throw new Error(`API WordPress : HTTP ${r.status}`)
    const batch = JSON.parse(new TextDecoder().decode(r.bytes)) as WpPost[]
    if (!Array.isArray(batch)) throw new Error('Structure de l\'API WordPress modifiée')
    posts.push(...batch)
    const total = Number(r.headers.get('x-wp-totalpages') ?? '1')
    if (page >= total) break
  }
  stats.found = posts.length

  const fresh: { articleId: string; title: string; text: string }[] = []
  for (const p of posts) {
    const title = stripTags(p.title.rendered)
    const text = stripTags(p.content.rendered)
    const pdfs = extractLinks(p.content.rendered, p.link, isPdfUrl)
    const res = await upsertPublication(ctx, {
      ref: `wp:${p.id}`, title, url: p.link, date: p.date_gmt?.slice(0, 10) ?? null, modified: p.modified_gmt, text,
      type: p.categories.map((c) => cats.get(c)).filter(Boolean).join(', ') || 'Actualité', pdfs,
    }, stats)
    if (res) fresh.push({ articleId: res.articleId, title, text })
  }
  await processPendingPdfs(ctx, stats)
  await analyzeNew(ctx, first ? fresh.slice(0, 3) : fresh, stats)
  void db
  return { ...stats, premiere_collecte: first }
}

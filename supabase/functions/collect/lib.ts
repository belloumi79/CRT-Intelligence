// Logique pure du moteur de veille (sans dépendance Deno) : testée par Vitest.

export interface SourceRow {
  id: string; name: string; kind: 'rss' | 'api' | 'website' | 'manual'; api: string | null
  url: string; query: string | null; language: string | null
}
export interface NormalizedDoc {
  title: string; abstract: string | null; url: string | null; doi: string | null
  authors: string[]; keywords: string[]; published_on: string | null; language: string | null
  doc_type: 'article' | 'patent' | 'regulation' | 'standard' | 'news' | 'report' | 'thesis' | 'event' | 'other'
  access: 'open' | 'paywalled' | 'unknown'; license: string | null; metadata: Record<string, unknown>
}
export interface CategoryKw { id: string; keywords: string[] }

export const CONTACT = 'salsa3abou@gmail.com'
export const USER_AGENT = `CRT-Intelligence/0.3 (veille technologique CRT-CETTEX; mailto:${CONTACT})`

// ---------------------------------------------------------------- utilitaires
export function stripTags(s: string | null | undefined): string | null {
  if (!s) return null
  const out = decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
  return out || null
}
export function decodeEntities(s: string): string {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&')
}
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}
export function cleanDoi(doi: string | null | undefined): string | null {
  if (!doi) return null
  const m = doi.trim().match(/10\.\d{4,9}\/\S+/)
  return m ? m[0].replace(/[.,;]+$/, '').toLowerCase() : null
}
export function canonicalUrl(url: string | null | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url.trim())
    if (!/^https?:$/.test(u.protocol)) return null
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$)/.test(k)) u.searchParams.delete(k)
    u.hash = ''
    return `${u.protocol}//${u.host.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}${u.search}`
  } catch { return null }
}
/** Empreinte de déduplication : DOI > URL canonique > titre normalisé. */
export function fingerprint(d: Pick<NormalizedDoc, 'doi' | 'url' | 'title'>): string {
  const doi = cleanDoi(d.doi)
  if (doi) return `doi:${doi}`
  const url = canonicalUrl(d.url)
  if (url) return `url:${url}`
  return `title:${fold(d.title).replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ').trim()}`
}
export function isoDate(parts: unknown): string | null {
  if (typeof parts === 'string') {
    const d = new Date(parts)
    return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
  }
  if (Array.isArray(parts) && parts.length && typeof parts[0] === 'number') {
    const [y, m = 1, day = 1] = parts as number[]
    return `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  }
  return null
}

// ---------------------------------------------------------------- URL de requête
/** `{today}` dans une requête est remplacé par la date du jour (AAAA-MM-JJ). */
export function buildRequestUrl(s: SourceRow, rows = 25, today = new Date()): string {
  const base = s.url
  const query = s.query?.replaceAll('{today}', today.toISOString().slice(0, 10))
  const q = query ? `${base.includes('?') ? '&' : '?'}${query}` : ''
  switch (s.api) {
    case 'crossref':  return `${base}${q}&rows=${rows}&mailto=${CONTACT}`
    case 'openalex':  return `${base}${q}&per-page=${rows}&mailto=${CONTACT}`
    case 'doaj':      return `${base}?pageSize=${rows}&sort=created_date:desc`
    case 'europepmc': return `${base}${q}&pageSize=${rows}&resultType=core`
    case 'arxiv':     return `${base}${q}&max_results=${rows}`
    default:          return `${base}${q}`
  }
}

// ---------------------------------------------------------------- analyseurs
type J = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

export function parseCrossref(json: J): NormalizedDoc[] {
  return (json?.message?.items ?? []).filter((it: J) => it.title?.[0]).map((it: J): NormalizedDoc => {
    const type = String(it.type ?? '')
    return {
      title: stripTags(it.title[0])!, abstract: stripTags(it.abstract),
      url: it.URL ?? null, doi: cleanDoi(it.DOI),
      authors: (it.author ?? []).map((a: J) => [a.given, a.family].filter(Boolean).join(' ')).filter(Boolean).slice(0, 20),
      keywords: (it.subject ?? []).slice(0, 10),
      published_on: isoDate(it.published?.['date-parts']?.[0] ?? it.issued?.['date-parts']?.[0] ?? it.created?.['date-time']),
      language: it.language ?? null,
      doc_type: type.includes('dissertation') ? 'thesis' : type.includes('report') ? 'report' : type.includes('standard') ? 'standard' : 'article',
      access: (it.license ?? []).some((l: J) => /creativecommons/.test(l.URL ?? '')) ? 'open' : 'unknown',
      license: it.license?.[0]?.URL ?? null,
      metadata: { publisher: it.publisher ?? null, container: it['container-title']?.[0] ?? null },
    }
  })
}

export function invertedIndexToText(idx: Record<string, number[]> | null | undefined): string | null {
  if (!idx) return null
  const words: string[] = []
  for (const [w, pos] of Object.entries(idx)) for (const p of pos) words[p] = w
  return words.filter(Boolean).join(' ') || null
}

export function parseOpenAlex(json: J): NormalizedDoc[] {
  return (json?.results ?? []).filter((w: J) => w.title || w.display_name).map((w: J): NormalizedDoc => ({
    title: stripTags(w.title ?? w.display_name)!, abstract: invertedIndexToText(w.abstract_inverted_index),
    url: w.primary_location?.landing_page_url ?? w.doi ?? null, doi: cleanDoi(w.doi),
    authors: (w.authorships ?? []).map((a: J) => a.author?.display_name).filter(Boolean).slice(0, 20),
    keywords: (w.keywords ?? w.concepts ?? []).map((k: J) => k.display_name).filter(Boolean).slice(0, 10),
    published_on: isoDate(w.publication_date), language: w.language ?? null,
    doc_type: w.type === 'dissertation' ? 'thesis' : w.type === 'report' ? 'report' : 'article',
    access: w.open_access?.is_oa === true ? 'open' : w.open_access?.is_oa === false ? 'paywalled' : 'unknown',
    license: w.primary_location?.license ?? null,
    metadata: { openalex_id: w.id, venue: w.primary_location?.source?.display_name ?? null, cited_by: w.cited_by_count ?? null },
  }))
}

export function parseDoaj(json: J): NormalizedDoc[] {
  return (json?.results ?? []).map((r: J) => r.bibjson).filter((b: J) => b?.title).map((b: J): NormalizedDoc => {
    const doi = (b.identifier ?? []).find((i: J) => String(i.type).toLowerCase() === 'doi')?.id
    const link = (b.link ?? []).find((l: J) => l.type === 'fulltext')?.url ?? b.link?.[0]?.url
    return {
      title: stripTags(b.title)!, abstract: stripTags(b.abstract), url: link ?? null, doi: cleanDoi(doi),
      authors: (b.author ?? []).map((a: J) => a.name).filter(Boolean).slice(0, 20),
      keywords: (b.keywords ?? []).slice(0, 10),
      published_on: b.year ? isoDate([Number(b.year), Number(b.month) || 1, 1]) : null,
      language: b.journal?.language?.[0] ?? null, doc_type: 'article', access: 'open',
      license: b.journal?.license?.[0]?.type ?? null, metadata: { journal: b.journal?.title ?? null },
    }
  })
}

export function parseEuropePmc(json: J): NormalizedDoc[] {
  return (json?.resultList?.result ?? []).filter((r: J) => r.title).map((r: J): NormalizedDoc => ({
    title: stripTags(r.title)!, abstract: stripTags(r.abstractText),
    url: r.doi ? `https://doi.org/${r.doi}` : `https://europepmc.org/article/${r.source}/${r.id}`, doi: cleanDoi(r.doi),
    authors: String(r.authorString ?? '').split(',').map((s: string) => s.trim()).filter(Boolean).slice(0, 20),
    keywords: (r.keywordList?.keyword ?? []).slice(0, 10),
    published_on: isoDate(r.firstPublicationDate ?? r.pubYear), language: r.language ?? null,
    doc_type: (r.pubTypeList?.pubType ?? []).some((t: string) => /patent/i.test(t)) ? 'patent' : 'article',
    access: r.isOpenAccess === 'Y' ? 'open' : 'unknown', license: r.license ?? null,
    metadata: { journal: r.journalTitle ?? null, pmid: r.pmid ?? null },
  }))
}

function tag(xml: string, name: string): string | null {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'))
  return m ? decodeEntities(m[1]).trim() : null
}
function allTags(xml: string, name: string): string[] {
  return [...xml.matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'gi'))].map((m) => m[1])
}

export function parseArxiv(xml: string): NormalizedDoc[] {
  return allTags(xml, 'entry').map((e): NormalizedDoc => {
    const id = tag(e, 'id')
    return {
      title: stripTags(tag(e, 'title'))!, abstract: stripTags(tag(e, 'summary')), url: id,
      doi: cleanDoi(tag(e, 'arxiv:doi')),
      authors: allTags(e, 'author').map((a) => stripTags(tag(a, 'name'))!).filter(Boolean).slice(0, 20),
      keywords: [...e.matchAll(/<category[^>]*term="([^"]+)"/g)].map((m) => m[1]).slice(0, 10),
      published_on: isoDate(tag(e, 'published')), language: 'en', doc_type: 'article', access: 'open',
      license: null, metadata: { preprint: true },
    }
  }).filter((d) => d.title)
}

/** RSS 2.0 et Atom. */
export function parseFeed(xml: string, language: string | null = null): NormalizedDoc[] {
  const items = allTags(xml, 'item')
  const entries = items.length ? items : allTags(xml, 'entry')
  return entries.map((e): NormalizedDoc => {
    const atomLink = e.match(/<link[^>]*href="([^"]+)"/i)?.[1]
    return {
      title: stripTags(tag(e, 'title')) ?? '', abstract: stripTags(tag(e, 'description') ?? tag(e, 'summary') ?? tag(e, 'content')),
      url: stripTags(tag(e, 'link')) ?? atomLink ?? null, doi: null,
      authors: [stripTags(tag(e, 'dc:creator') ?? tag(e, 'author'))].filter(Boolean) as string[],
      keywords: allTags(e, 'category').map((c) => stripTags(c)!).filter(Boolean).slice(0, 10),
      published_on: isoDate(tag(e, 'pubDate') ?? tag(e, 'published') ?? tag(e, 'updated') ?? tag(e, 'dc:date')),
      language, doc_type: 'news', access: 'unknown', license: null, metadata: {},
    }
  }).filter((d) => d.title)
}

export function parse(source: SourceRow, body: string): NormalizedDoc[] {
  if (source.kind === 'rss') return parseFeed(body, source.language)
  switch (source.api) {
    case 'crossref':  return parseCrossref(JSON.parse(body))
    case 'openalex':  return parseOpenAlex(JSON.parse(body))
    case 'doaj':      return parseDoaj(JSON.parse(body))
    case 'europepmc': return parseEuropePmc(JSON.parse(body))
    case 'arxiv':     return parseArxiv(body)
    default: throw new Error(`Connecteur non pris en charge : ${source.kind}/${source.api ?? '-'}`)
  }
}

/** Une date de publication future (numéro « à paraître ») n'est pas une date fiable : on la garde en métadonnée. */
export function sanitizeDates(d: NormalizedDoc, today = new Date()): NormalizedDoc {
  if (d.published_on && d.published_on > today.toISOString().slice(0, 10)) {
    return { ...d, published_on: null, metadata: { ...d.metadata, announced_date: d.published_on } }
  }
  return d
}

// ---------------------------------------------------------------- classification
export interface Classification { category_id: string; confidence: number }

/** Classification déterministe par mots-clés de la taxonomie (pas d'IA payante). */
export function classify(doc: Pick<NormalizedDoc, 'title' | 'abstract' | 'keywords'>, cats: CategoryKw[]): Classification[] {
  const title = ` ${fold(doc.title)} `
  const body = ` ${fold([doc.abstract ?? '', doc.keywords.join(' ')].join(' '))} `
  const out: Classification[] = []
  for (const c of cats) {
    let score = 0
    for (const raw of c.keywords) {
      const k = fold(raw)
      if (!k.trim()) continue
      const re = new RegExp(`(^|[^a-z0-9])${k.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g')
      score += (title.match(re)?.length ?? 0) * 2 + Math.min(body.match(re)?.length ?? 0, 3)
    }
    if (score >= 2) out.push({ category_id: c.id, confidence: Math.min(0.3 + score * 0.1, 0.95) })
  }
  return out.sort((a, b) => b.confidence - a.confidence).slice(0, 4)
}

const TEXTILE_TERMS = ['textile', 'fabric', 'fibre', 'fiber', 'yarn', 'garment', 'apparel', 'clothing', 'fashion', 'cotton', 'polyester', 'wool', 'knit', 'woven', 'nonwoven', 'dyeing', 'tissu', 'vetement', 'habillement']

/** Pertinence 0..1 : présence de vocabulaire textile + domaines reconnus + accès libre + fraîcheur. */
export function relevance(doc: NormalizedDoc, classes: Classification[], today = new Date()): number {
  const text = fold(`${doc.title} ${doc.abstract ?? ''}`)
  const textile = TEXTILE_TERMS.some((t) => text.includes(t)) ? 0.4 : 0
  const domains = Math.min(classes.length, 3) * 0.12
  const open = doc.access === 'open' ? 0.1 : 0
  let fresh = 0
  if (doc.published_on) {
    const days = (today.getTime() - new Date(doc.published_on).getTime()) / 86_400_000
    fresh = days < 90 ? 0.14 : days < 365 ? 0.07 : 0
  }
  return Math.round(Math.min(textile + domains + open + fresh, 1) * 1000) / 1000
}

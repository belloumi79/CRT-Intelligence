import { describe, expect, it } from 'vitest'
import { buildRequestUrl, canonicalUrl, classify, cleanDoi, fingerprint, invertedIndexToText,
  parseArxiv, parseCrossref, parseFeed, parseOpenAlex, relevance, sanitizeDates, stripTags } from './lib'

const cats = [
  { id: 'recy', keywords: ['recycling', 'depolymerization', 'recyclage'] },
  { id: 'fib', keywords: ['polyester', 'nylon'] },
  { id: 'tein', keywords: ['dyeing'] },
]

describe('normalisation', () => {
  it('nettoie DOI, URL et balises', () => {
    expect(cleanDoi('https://doi.org/10.1016/J.Polymer.2025.1.')).toBe('10.1016/j.polymer.2025.1')
    expect(cleanDoi('pas un doi')).toBeNull()
    expect(canonicalUrl('https://www.Example.org/a/?utm_source=x&id=2#top')).toBe('https://example.org/a?id=2')
    expect(canonicalUrl('javascript:alert(1)')).toBeNull()
    expect(stripTags('<jats:p>Bio&amp;tech <b>PET</b></jats:p>')).toBe('Bio&tech PET')
  })
  it('empreinte : DOI prioritaire, puis URL, puis titre', () => {
    expect(fingerprint({ doi: '10.1234/ABC', url: 'https://x.org', title: 't' })).toBe('doi:10.1234/abc')
    expect(fingerprint({ doi: null, url: 'https://www.x.org/p/', title: 't' })).toBe('url:https://x.org/p')
    expect(fingerprint({ doi: null, url: null, title: 'Teinture  Écologique !' })).toBe('title:teinture ecologique')
  })
  it('reconstruit un résumé OpenAlex', () => {
    expect(invertedIndexToText({ textile: [0], recycling: [1], works: [2] })).toBe('textile recycling works')
  })
  it('ajoute mailto et pagination', () => {
    const u = buildRequestUrl({ id: '1', name: 'c', kind: 'api', api: 'crossref', url: 'https://api.crossref.org/works', query: 'query.bibliographic=textile', language: null })
    expect(u).toContain('?query.bibliographic=textile&rows=25&mailto=')
  })
})

describe('dates', () => {
  it('remplace {today} et écarte les dates futures', () => {
    const u = buildRequestUrl({ id: '1', name: 'o', kind: 'api', api: 'openalex', url: 'https://api.openalex.org/works', query: 'filter=to_publication_date:{today}', language: null }, 5, new Date('2026-12-16T12:00:00Z'))
    expect(u).toContain('to_publication_date:2026-12-16')
    const d = sanitizeDates({ title: 't', abstract: null, url: null, doi: null, authors: [], keywords: [], published_on: '2027-12-01', language: null, doc_type: 'article', access: 'open', license: null, metadata: {} }, new Date('2026-12-16'))
    expect(d.published_on).toBeNull(); expect(d.metadata.announced_date).toBe('2027-12-01')
  })
})

describe('analyseurs', () => {
  it('Crossref', () => {
    const d = parseCrossref({ message: { items: [{ title: ['Chemical recycling of polyester textiles'], DOI: '10.1016/X', URL: 'https://doi.org/10.1/x',
      author: [{ given: 'A.', family: 'Ben Salah' }], published: { 'date-parts': [[2026, 3, 2]] }, type: 'journal-article',
      license: [{ URL: 'http://creativecommons.org/licenses/by/4.0/' }], abstract: '<jats:p>Depolymerization of PET.</jats:p>' }, { title: [] }] } })
    expect(d).toHaveLength(1)
    expect(d[0]).toMatchObject({ doi: '10.1016/x', published_on: '2026-03-02', access: 'open', authors: ['A. Ben Salah'], abstract: 'Depolymerization of PET.' })
  })
  it('OpenAlex', () => {
    const d = parseOpenAlex({ results: [{ id: 'W1', title: 'Waterless dyeing', doi: 'https://doi.org/10.3390/Y', publication_date: '2026-11-01',
      open_access: { is_oa: false }, authorships: [{ author: { display_name: 'B. Trabelsi' } }], abstract_inverted_index: { supercritical: [0], co2: [1] } }] })
    expect(d[0]).toMatchObject({ doi: '10.3390/y', access: 'paywalled', abstract: 'supercritical co2' })
  })
  it('arXiv (Atom)', () => {
    const xml = `<feed><entry><id>http://arxiv.org/abs/2612.1</id><published>2026-12-01T00:00:00Z</published>
      <title>Smart  textile sensors</title><summary>Conductive yarn.</summary><author><name>C. Ali</name></author>
      <category term="physics.app-ph"/></entry></feed>`
    expect(parseArxiv(xml)[0]).toMatchObject({ title: 'Smart textile sensors', published_on: '2026-12-01', authors: ['C. Ali'], access: 'open' })
  })
  it('RSS 2.0 avec CDATA', () => {
    const xml = `<rss><channel><item><title><![CDATA[Nouvelle directive & textile]]></title><link>https://ex.org/n1</link>
      <pubDate>Tue, 15 Dec 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;Texte&lt;/p&gt;</description></item></channel></rss>`
    expect(parseFeed(xml, 'fr')[0]).toMatchObject({ title: 'Nouvelle directive & textile', url: 'https://ex.org/n1', published_on: '2026-12-15', doc_type: 'news', language: 'fr' })
  })
})

describe('classification et pertinence', () => {
  const doc = { title: 'Enzymatic depolymerization for polyester recycling', abstract: 'Recycling of polyester fabric waste.', keywords: [] as string[] }
  it('classe selon les mots-clés, titre pondéré', () => {
    const c = classify(doc, cats)
    expect(c.map((x) => x.category_id)).toEqual(['recy', 'fib'])
    expect(c[0].confidence).toBeLessThanOrEqual(0.95)
  })
  it("n'invente pas de domaine sans mot-clé", () => {
    expect(classify({ title: 'Quantum chromodynamics', abstract: null, keywords: [] }, cats)).toEqual([])
  })
  it('ne confond pas un mot-clé au milieu d’un autre mot', () => {
    expect(classify({ title: 'Undyeing processes', abstract: null, keywords: [] }, cats)).toEqual([])
  })
  it('pertinence bornée et cohérente', () => {
    const full = { ...doc, url: null, doi: null, authors: [], published_on: '2026-12-01', language: 'en', doc_type: 'article' as const, access: 'open' as const, license: null, metadata: {} }
    const r = relevance(full, classify(doc, cats), new Date('2026-12-16'))
    expect(r).toBeGreaterThan(0.7); expect(r).toBeLessThanOrEqual(1)
    expect(relevance({ ...full, title: 'Quantum', abstract: null, access: 'unknown', published_on: null }, [])).toBe(0)
  })
})

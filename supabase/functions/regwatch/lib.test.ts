import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { classify, mixedDecode, pageFromText, parseAnalysis, parseIortLatest, parseTitle, subjectOf, normalizeText, sha256Hex } from './lib'
import { dueNow, lastSlot, slotHours } from './schedule'

const fx = (f: string) => new URL(`./fixtures/${f}`, import.meta.url)

describe('IORT : page « Dernier journal paru » réelle (JORT n° 119 du 15/12/2026)', () => {
  const fr = parseIortLatest(mixedDecode(readFileSync(fx('iort_dernier_fr_2026-12-15.html'))))!
  const ar = parseIortLatest(mixedDecode(readFileSync(fx('iort_dernier_ar_2026-12-15.html'))))!
  it('numéro, date et sommaire complet', () => {
    expect(fr.number).toBe('119'); expect(fr.date).toBe('2026-12-15')
    expect(fr.items).toHaveLength(77); expect(fr.occurrences).toBe(77)
  })
  it('rubriques et encodage mixte corrigés', () => {
    expect(fr.items[0].section).toBe('Présidence de la République')
    expect(fr.items[1].section).toBe('Ministère de la Justice')
    expect(fr.items[76].title).toContain('ministre de l’emploi')
    expect(fr.items.every((i) => !/[\u0080-\u009f\ufffd]/.test(i.title + (i.section ?? '')))).toBe(true)
  })
  it('sommaire arabe aligné sur le français', () => {
    expect(ar.number).toBe('119'); expect(ar.items).toHaveLength(77)
    expect(ar.items[0].title).toMatch(/^أمر عدد 298 لسنة 2026/)
  })
  it('page exacte lue dans le PDF du texte', () => {
    expect(pageFromText(readFileSync(fx('iort_texte_fr_p3030.txt'), 'utf8'))).toBe(3030)
    expect(pageFromText('صفحـة 3115 الرائد الرسمي')).toBe(3115)
    expect(pageFromText('N° 119 Journal Officiel de la République Tunisienne — 15 décembre 2026 Page 3029 MINISTERE')).toBe(3029)
  })
  it('édition sans texte textile : aucune pertinence élevée', () => {
    expect(fr.items.map((i) => classify(i.title, '', i.section ?? '').level).filter((l) => l === 'elevee' || l === 'moyenne')).toHaveLength(0)
  })
})

describe('intitulés et classification', () => {
  it('type, numéro, date', () => {
    expect(parseTitle('Décret n° 2026-298 du 10 décembre 2026, portant convocation')).toEqual({ type: 'décret', number: '2026-298', date: '2026-12-10' })
    expect(parseTitle('Arrêté de la ministre de la justice du 1er mars 2026, portant')).toMatchObject({ type: 'arrêté', date: '2026-03-01' })
    expect(parseTitle('Loi n° 2016-71 du 30 septembre 2016, portant loi de l’investissement').type).toBe('loi')
  })
  it('l’autorité signataire n’est pas le sujet', () => {
    expect(subjectOf('Arrêté du ministre de l’industrie du 19 novembre 2026, portant institution d’un permis')).toBe(' portant institution d’un permis')
    expect(classify('Arrêté du ministre de l’industrie, des mines et de l’énergie du 19 novembre 2026, portant institution d’un permis de recherche de substances minérales').level).not.toBe('moyenne')
  })
  it('texte textile direct : pertinence élevée', () => {
    const c = classify('Décret n° 2027-1 du 2 janvier 2027, fixant les conditions d’octroi de la prime au profit des entreprises du secteur du textile et de l’habillement')
    expect(c.level).toBe('elevee'); expect(c.subsectors).toEqual(expect.arrayContaining(['textile', 'habillement'])); expect(c.domains).toContain('investissement')
  })
  it('texte arabe', () => {
    expect(classify('قرار يتعلق بضبط شروط تصدير الملابس والجلود').subsectors).toEqual(expect.arrayContaining(['habillement', 'cuir_chaussure']))
  })
  it('nominations et concours écartés même avec un mot-clé', () => {
    expect(classify('Arrêté du 3 mars 2027, portant nomination d’un directeur au centre technique du textile').level).toBe('aucune')
  })
  it('un domaine cité ailleurs sur la page ne suffit pas', () => {
    expect(classify('Arrêté du 15 décembre 2026, portant autorisation d’une ligne électrique', 'emploi travail salaires cotisations').domains).not.toContain('emploi_salaires')
  })
  it('transversal seul : pertinence moyenne au plus', () => {
    expect(classify('Décret du 2 janvier 2027, relatif au régime fiscal et douanier des entreprises totalement exportatrices').level).toBe('moyenne')
  })
  it('normalisation des formes de présentation arabes', () => {
    expect(normalizeText('\u202bاﻻطﻼع\u202c')).toBe('الاطلاع')
  })
})

describe('analyse IA : garde-fous', () => {
  const src = 'Art. 2 - Les entreprises textiles doivent déclarer leurs rejets avant le 31 mars 2027. Art. 3 - Le présent arrêté entre en vigueur.'
  it('conserve une échéance présente dans le texte', () => {
    const a = parseAnalysis('```json{"summary":"s","relevance":"elevee","deadlines":[{"date":"2027-03-31","event":"déclaration"}],"official_excerpt":"Les entreprises textiles doivent déclarer leurs rejets"}```', src)!
    expect(a.deadlines).toHaveLength(1); expect(a.official_excerpt).not.toBe('')
  })
  it('écarte une date ou une citation inventée', () => {
    const a = parseAnalysis('{"summary":"s","relevance":"elevee","deadlines":[{"date":"2028-06-15","event":"x"}],"official_excerpt":"Les entreprises paieront une taxe de 5 %"}', src)!
    expect(a.deadlines).toHaveLength(0); expect(a.official_excerpt).toBe('')
  })
  it('niveau inconnu ramené à faible ; JSON invalide refusé', () => {
    expect(parseAnalysis('{"relevance":"certaine"}', src)!.relevance).toBe('faible')
    expect(parseAnalysis('pas de json', src)).toBeNull()
  })
  it('empreinte SHA-256', async () => {
    expect(await sha256Hex(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})

describe('planification', () => {
  const base = { checks_per_day: 3, last_checked_at: null, last_success_at: null, config: {} }
  it('créneaux', () => {
    expect(slotHours(base)).toEqual([7, 13, 19])
    expect(slotHours({ ...base, checks_per_day: 1, config: { hours_utc: [17] } })).toEqual([17])
  })
  it('créneau de la veille avant le premier de la journée', () => {
    expect(lastSlot({ ...base, config: { hours_utc: [17] } }, new Date('2026-12-16T09:00:00Z')).toISOString()).toBe('2026-12-15T17:00:00.000Z')
  })
  it('déjà réussi : rien à faire ; échec : nouvel essai après 50 min', () => {
    const now = new Date('2026-12-16T18:30:00Z'); const s = { ...base, checks_per_day: 1, config: { hours_utc: [17] } }
    expect(dueNow({ ...s, last_success_at: '2026-12-16T17:05:00Z', last_checked_at: '2026-12-16T17:05:00Z' }, now)).toBe(false)
    expect(dueNow({ ...s, last_success_at: '2026-12-15T17:05:00Z', last_checked_at: '2026-12-16T18:00:00Z' }, now)).toBe(false)
    expect(dueNow({ ...s, last_success_at: '2026-12-15T17:05:00Z', last_checked_at: '2026-12-16T17:30:00Z' }, now)).toBe(true)
  })
})

import { commonUrls, extractLinks, parseApiiPage, parseTtList, ttDescription, decodeEntities } from './lib'

describe('APII : pages réelles (16/12/2026)', () => {
  const news = parseApiiPage(mixedDecode(readFileSync(fx('apii_allnews.html'))), 'https://www.tunisieindustrie.nat.tn/fr/allnews.asp')
  const courrier = parseApiiPage(mixedDecode(readFileSync(fx('apii_courrier.html'))), 'https://www.tunisieindustrie.nat.tn/fr/doc.asp?mcat=3&mrub=187')
  it('encadrés d’actualité avec titre et texte', () => {
    expect(news.news.length).toBeGreaterThanOrEqual(5)
    const sapri = news.news.find((n) => n.title.includes('SAPRI 2026'))!
    expect(sapri.text).toContain('Date limite de candidature : 08 novembre 2026')
  })
  it('PDF du Courrier de l’industrie en URL absolue, menus communs écartés', () => {
    const c = courrier.pdfs.find((l) => l.url.endsWith('/download/ci/ci-141.pdf'))!
    expect(c.url).toBe('https://www.tunisieindustrie.nat.tn/fr/download/ci/ci-141.pdf')
    expect(c.title).toContain('Transformation digitale')
    const common = commonUrls([news.pdfs, courrier.pdfs], 2)
    expect(common.has('https://www.tunisieindustrie.nat.tn/fr/download/cfga/LOI71-2016_fr.pdf')).toBe(true)
    expect(common.has(c.url)).toBe(false)
  })
})

describe('Tunisia Textile : listes réelles', () => {
  const act = parseTtList(readFileSync(fx('tt_actualites.html'), 'utf8'))
  it('titre, lien, date, extrait', () => {
    expect(act.length).toBeGreaterThanOrEqual(5)
    expect(act[0]).toMatchObject({ id: '313', date: '2024-12-05', title: 'Au-delà de l’habillement : l’essor des textiles connectés' })
    expect(act[0].excerpt).toContain('textiles électroniques')
  })
  it('infothèque et description complète', () => {
    expect(parseTtList(readFileSync(fx('tt_infotheque.html'), 'utf8'))[0].date).toBe('2024-12-16')
    expect(ttDescription(readFileSync(fx('tt_detail.html'), 'utf8'))).toContain('Loomia Electronic Layer')
  })
})

describe('WordPress (FTTH, MFCPOLE) : réponses réelles de l’API', () => {
  it('liens PDF du contenu et entités', () => {
    const posts = JSON.parse(readFileSync(fx('mfc_posts.json'), 'utf8')) as { link: string; content: { rendered: string }; title: { rendered: string } }[]
    expect(posts[0].title.rendered).toContain('GREENTEX')
    const pdfs = posts.flatMap((p) => extractLinks(p.content.rendered, p.link, (u) => /\.pdf$/i.test(u)))
    expect(pdfs.every((l) => l.url.startsWith('https://'))).toBe(true)
    expect(decodeEntities('Smart &#038; Sustainable &#8211; l&rsquo;industrie')).toBe('Smart & Sustainable – l’industrie')
  })
  it('source sectorielle : pertinence au moins moyenne pour un appel à projets', () => {
    expect(classify('Appel à candidatures : programme d’accompagnement export', 'subventions pour les entreprises', '', { sector: true }).level).not.toBe('aucune')
  })
})

describe('sources sectorielles : niveau élevé réservé aux opportunités', () => {
  it('actualité générale : moyenne', () => {
    expect(classify('Innovation textile : le Hackathon dévoile ses réalisations', '', '', { sector: true }).level).toBe('moyenne')
  })
  it('appel à candidatures textile : élevée', () => {
    expect(classify('Textile : appel à candidatures pour les entreprises', 'Date limite : 30 janvier 2027', '', { sector: true }).level).toBe('elevee')
  })
})

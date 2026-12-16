// Veille réglementaire : logique pure (analyse HTML IORT, intitulés, classification).
// Testée par Vitest (apps/web : npm run test:engine).

// ---------------------------------------------------------------------
// Décodage : les pages IORT mélangent UTF-8 et Windows-1252
// ---------------------------------------------------------------------
const CP1252: Record<number, number> = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02c6,
  0x89: 0x2030, 0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152, 0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c,
  0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014, 0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a,
  0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178,
}
export function mixedDecode(b: Uint8Array): string {
  let out = ''
  let i = 0
  while (i < b.length) {
    const c = b[i]
    let len = 0
    if (c < 0x80) { out += String.fromCharCode(c); i++; continue }
    if (c >= 0xc2 && c <= 0xdf) len = 2
    else if (c >= 0xe0 && c <= 0xef) len = 3
    else if (c >= 0xf0 && c <= 0xf4) len = 4
    let ok = len > 0 && i + len <= b.length
    for (let k = 1; ok && k < len; k++) if ((b[i + k] & 0xc0) !== 0x80) ok = false
    if (ok) {
      out += new TextDecoder().decode(b.subarray(i, i + len)); i += len
    } else {
      out += String.fromCharCode(CP1252[c] ?? c); i++
    }
  }
  return out
}

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', deg: '°', rsquo: '’', lsquo: '‘', laquo: '«', raquo: '»',
  ldquo: '“', rdquo: '”', hellip: '…', ndash: '–', mdash: '—', euro: '€', oelig: 'œ', OElig: 'Œ', middot: '·', bull: '•',
  eacute: 'é', egrave: 'è', ecirc: 'ê', euml: 'ë', agrave: 'à', acirc: 'â', ccedil: 'ç', icirc: 'î', iuml: 'ï',
  ocirc: 'ô', ouml: 'ö', ugrave: 'ù', ucirc: 'û', uuml: 'ü', Eacute: 'É', Egrave: 'È', Ecirc: 'Ê', Agrave: 'À', Acirc: 'Â', Ccedil: 'Ç', Ocirc: 'Ô',
}
export function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
    return ENTITIES[e] ?? ENTITIES[e.toLowerCase()] ?? m
  })
}
/** Caractères de contrôle C1 issus d'un double encodage Windows-1252 (ex. U+0092 → ’). */
export const fixC1 = (s: string) => s.replace(/[\u0080-\u009f]/g, (c) => String.fromCharCode(CP1252[c.charCodeAt(0)] ?? 0x20))
export const stripTags = (s: string) => fixC1(decodeEntities(s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '))).replace(/\s+/g, ' ').trim()

/** Normalisation du texte extrait des PDF (formes de présentation arabes, marques bidi). */
export function normalizeText(s: string): string {
  return s.normalize('NFKC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/[ \t]+/g, ' ').trim()
}

// ---------------------------------------------------------------------
// IORT (WebDev) : formulaire, actions, page « Dernier journal paru »
// ---------------------------------------------------------------------
export function formAction(html: string): string | null {
  return html.match(/<FORM[^>]+ACTION="([^"]+)"/i)?.[1] ?? null
}

export interface IortItem { position: number; section: string | null; title: string }
export interface IortLatest { number: string; date: string; occurrences: number; items: IortItem[] }

/** Analyse la page « Dernier journal officiel » (version française ou arabe). */
export function parseIortLatest(html: string): IortLatest | null {
  const head = stripTags(html)
  const m = head.match(/JORT\s*n°\s*:?\s*(\d+)\s*du\s*(\d{2})\/(\d{2})\/(\d{4})/i)
    ?? head.match(/رائد\s*عدد\s*:?\s*(\d+)\s*بتاريخ\s*(\d{2})\/(\d{2})\/(\d{4})/)
  if (!m) return null
  const occ = Number(html.match(/name=_A12_OCC value=(\d+)/i)?.[1] ?? '0')
  const items: IortItem[] = []
  // Chaque ligne du tableau WebDev porte un id A12_<rang> ; la rubrique (ministère) n'apparaît qu'en tête de groupe
  const blocks = html.split(/id="A12_(\d+)"/)
  let section: string | null = null
  for (let i = 1; i < blocks.length; i += 2) {
    const pos = Number(blocks[i]); const body = blocks[i + 1]
    const sec = body.match(/id="_\d+_A3">([\s\S]*?)<\/div>/i)
    if (sec && stripTags(sec[1])) section = stripTags(sec[1])
    const t = body.match(/name=A2 [^>]*>([\s\S]*?)<\/a>/i)
    if (t && stripTags(t[1])) items.push({ position: pos, section, title: stripTags(t[1]) })
  }
  return { number: m[1], date: `${m[4]}-${m[3]}-${m[2]}`, occurrences: occ, items }
}

const MONTHS: Record<string, string> = {
  janvier: '01', février: '02', fevrier: '02', mars: '03', avril: '04', mai: '05', juin: '06', juillet: '07',
  août: '08', aout: '08', septembre: '09', octobre: '10', novembre: '11', décembre: '12', decembre: '12',
}

/** Type, numéro et date d'un intitulé officiel français. */
export function parseTitle(title: string): { type: string | null; number: string | null; date: string | null } {
  const t = title.toLowerCase()
  const types: [RegExp, string][] = [
    [/^loi organique/, 'loi organique'], [/^loi/, 'loi'], [/^décret[- ]loi/, 'décret-loi'], [/^décret présidentiel/, 'décret présidentiel'],
    [/^décret gouvernemental/, 'décret gouvernemental'], [/^décret/, 'décret'], [/^arrêté/, 'arrêté'], [/^par arrêté/, 'arrêté'],
    [/^décision/, 'décision'], [/^par décision/, 'décision'], [/^circulaire/, 'circulaire'], [/^avis/, 'avis'], [/^ordonnance/, 'ordonnance'],
  ]
  const type = types.find(([r]) => r.test(t))?.[1] ?? null
  const num = title.match(/n°\s*([0-9]{4}-[0-9]+|[0-9]+)/i)?.[1] ?? null
  const d = t.match(/du (\d{1,2})(?:er)? (janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre) (\d{4})/)
  const date = d ? `${d[3]}-${MONTHS[d[2]]}-${d[1].padStart(2, '0')}` : null
  return { type, number: num, date }
}

/** Page exacte du JORT, lue dans le pied de page du PDF du texte. */
export function pageFromText(text: string): number | null {
  const m = text.match(/Page\s+(\d{1,5})\s+Journal Officiel/i)
    ?? text.match(/Journal Officiel de la République Tunisienne\s*[—–-]+\s*\d{1,2}(?:er)? \S+ \d{4}\s+Page\s+(\d{1,5})/i)
    ?? text.match(/صفح\S*\s+(\d{1,5})/)
  return m ? Number(m[1]) : null
}

// ---------------------------------------------------------------------
// Classification textile / domaines réglementaires
// ---------------------------------------------------------------------
const norm = (s: string) => ` ${s.normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'`]/g, ' ').replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ')} `

export const TEXTILE_TERMS: Record<string, string[]> = {
  textile: ['textile', 'textiles', 'industries textiles', 'fibres textiles', 'impression textile', 'نسيج', 'النسيج', 'صناعة النسيج', 'النسيج الصناعي'],
  habillement: ['habillement', 'confection', 'vetement', 'vetements', 'pret a porter', 'الملابس', 'صناعة الملابس'],
  filature_tissage: ['filature', 'tissage', 'bonneterie', 'tissu', 'tissus', 'الحياكة', 'الغزل'],
  ennoblissement: ['ennoblissement', 'teinture', 'teintureries', 'blanchisserie', 'delavage', 'الصباغة'],
  cuir_chaussure: ['cuir', 'cuirs', 'chaussure', 'chaussures', 'tannerie', 'tanneries', 'maroquinerie', 'الجلود', 'الأحذية'],
}
export const DOMAIN_TERMS: Record<string, string[]> = {
  investissement: ['investissement', 'investissements', 'avantages fiscaux', 'prime', 'primes', 'incitation', 'incitations', 'الاستثمار'],
  fiscalite: ['fiscal', 'fiscale', 'fiscalite', 'impot', 'impots', 'taxe', 'taxes', 'tva', 'droit de consommation', 'loi de finances', 'الجباية', 'الأداء'],
  douanes: ['douane', 'douanes', 'douanier', 'douaniers', 'tarif douanier', 'regime suspensif', 'entrepot', 'الديوانة'],
  export_import: ['exportation', 'exportations', 'export', 'importation', 'importations', 'commerce exterieur', 'totalement exportatrice', 'origine', 'التصدير', 'التوريد'],
  emploi_salaires: ['salaire minimum', 'smig', 'salaires', 'convention collective', 'code du travail', 'travail', 'emploi', 'الأجور', 'الشغل'],
  formation: ['formation professionnelle', 'apprentissage', 'التكوين المهني'],
  securite_sociale: ['securite sociale', 'cnss', 'cotisation', 'cotisations', 'الضمان الاجتماعي'],
  sante_securite: ['sante et securite au travail', 'hygiene', 'accidents du travail', 'maladies professionnelles', 'الصحة والسلامة المهنية'],
  environnement: ['environnement', 'dechets', 'dechet', 'pollution', 'rejets', 'eaux usees', 'economie circulaire', 'البيئة', 'النفايات'],
  energie: ['energie', 'energetique', 'efficacite energetique', 'electricite', 'gaz', 'photovoltaique', 'الطاقة'],
  normes_qualite: ['norme', 'normes', 'normalisation', 'conformite', 'certification', 'controle technique', 'innorpi', 'metrologie', 'étiquetage', 'etiquetage', 'المواصفات'],
  financement: ['financement', 'subvention', 'subventions', 'fonds', 'credit', 'garantie', 'mise a niveau', 'التمويل'],
  accords_commerciaux: ['accord', 'accords commerciaux', 'libre echange', 'zleca', 'agadir', 'union europeenne', 'اتفاقية'],
  opportunites: ['appel a projets', 'appel a candidatures', 'appel a manifestation d interet', 'appel d offres', 'invitation to tender', 'call for', 'date limite', 'inscription', 'candidature', 'programme d accompagnement', 'prix', 'concours de l innovation'],
  industrie: ['industrie', 'industriel', 'industriels', 'industrielle', 'entreprises industrielles', 'الصناعة'],
}
// Textes sans intérêt économique pour les entreprises (nominations, concours internes…)
const NOISE = ['nomination', 'portant nomination', 'est nomme', 'est nommee', 'concours interne', 'concours externe', 'examen professionnel',
  'classe exceptionnelle', 'cessation de fonctions', 'mise a la retraite', 'attribution de la classe', 'promotion au grade', 'تسمية', 'مناظرة']

export interface Classification {
  score: number; level: 'elevee' | 'moyenne' | 'faible' | 'aucune'
  keywords: string[]; domains: string[]; subsectors: string[]
}

/** Objet du texte : l'intitulé sans l'autorité signataire (évite « ministère de l'industrie » = sujet industriel). */
export function subjectOf(title: string): string {
  const m = title.match(/\bdu \d{1,2}(?:er)? [a-zéèûô]+ \d{4}\s*,?/i) ?? title.match(/مؤر\S* في \d{1,2} \S+ \d{4}/)
  return m && m.index !== undefined ? title.slice(m.index + m[0].length) : title
}

export function classify(title: string, body = '', section = '', opts: { sector?: boolean } = {}): Classification {
  const t = norm(subjectOf(title)), b = norm(body.slice(0, 20000)), s = norm(section)
  // Arabe : préfixes collés (و، ب، ل، ال) tolérés en cherchant la racine sans l'article
  const arCore = (k: string) => norm(k).trim().split(' ').map((w) => w.replace(/^ال/, '')).join(' ')
  const hits = (terms: string[], txt: string) => terms.filter((k) => (/[\u0600-\u06ff]/.test(k) ? txt.includes(arCore(k)) : txt.includes(norm(k))))
  const keywords = new Set<string>(); const subsectors: string[] = []; const domains: string[] = []
  let score = 0
  for (const [sub, terms] of Object.entries(TEXTILE_TERMS)) {
    const ht = hits(terms, t), hb = hits(terms, b)
    if (ht.length || hb.length) { subsectors.push(sub); [...ht, ...hb].forEach((k) => keywords.add(k)); score += ht.length ? 0.6 : 0.35 }
  }
  for (const [dom, terms] of Object.entries(DOMAIN_TERMS)) {
    const ht = hits(terms, t), hb = hits(terms, b)
    // Dans le corps (la page du JORT contient aussi d'autres textes), un domaine ne compte qu'avec un terme textile
    if (ht.length || (hb.length && subsectors.length)) { domains.push(dom); [...ht, ...hb].forEach((k) => keywords.add(k)); score += ht.length ? 0.2 : 0.05 }
  }
  if (/industrie|commerce|finances|affaires sociales|environnement|economie|emploi|energie|الصناعة|المالية|التجارة/.test(s)) score += 0.05
  // Source sectorielle (FTTH, MFCPOLE, Tunisia Textile) : toute publication concerne la filière
  if (opts.sector) { score += 0.25; if (!subsectors.length) subsectors.push('textile') }
  if (NOISE.some((n) => t.includes(norm(n)))) score = Math.min(score, 0.1)
  score = Math.min(1, Math.round(score * 1000) / 1000)
  let level: Classification['level'] = subsectors.length && score >= 0.6 ? 'elevee' : score >= 0.35 ? 'moyenne' : score >= 0.15 ? 'faible' : 'aucune'
  // Source sectorielle : « élevée » réservée aux opportunités et aux sujets réglementaires ou financiers
  const ACTION = ['opportunites', 'fiscalite', 'douanes', 'export_import', 'financement', 'investissement', 'normes_qualite', 'environnement', 'emploi_salaires', 'securite_sociale', 'sante_securite']
  if (opts.sector && level === 'elevee') {
    // l'opportunité ou le sujet réglementaire doit figurer dans l'intitulé, pas seulement dans le corps
    const nt = norm(title)
    const inTitle = ACTION.some((d) => (DOMAIN_TERMS[d] ?? []).some((k) => nt.includes(norm(k))))
    if (!inTitle) level = 'moyenne'
  }
  return { score, level, keywords: [...keywords], domains, subsectors }
}

// ---------------------------------------------------------------------
// Analyse IA (prompt et lecture de la réponse)
// ---------------------------------------------------------------------
export const ANALYSIS_PROMPT =
  'Tu es analyste réglementaire au Centre technique du textile (CETTEX, Tunisie). On te donne un texte publié au Journal officiel de la République tunisienne. ' +
  'Règles absolues : ne jamais inventer d\'obligation, de date, de montant ou d\'interprétation ; citer uniquement ce qui est écrit ; ' +
  'si une information n\'est pas dans le texte, laisser le champ vide. Les impacts sont des hypothèses à faire valider par un juriste. ' +
  'Réponds uniquement en JSON : {"official_excerpt": "phrase(s) clés recopiées mot pour mot", "summary": "résumé factuel en français (3 phrases max)", ' +
  '"direct_textile": true|false, "relevance": "elevee|moyenne|faible|aucune", "subsectors": ["..."], "domains": ["..."], ' +
  '"affected_companies": "...", "obligations": [{"text": "...", "article": "Art. n"}], "deadlines": [{"date": "AAAA-MM-JJ", "event": "...", "article": "Art. n"}], ' +
  '"impact": "impact potentiel pour les entreprises textiles (hypothèse)", "to_validate": ["points nécessitant une validation juridique"]}'

export const PUBLICATION_PROMPT =
  'Tu es chargé de veille au Centre technique du textile (CETTEX, Tunisie). On te donne une publication d\'un organisme tunisien (agence, fédération, pôle de compétitivité). ' +
  'Règles absolues : ne jamais inventer de date, de montant, de condition ou d\'avantage ; citer uniquement ce qui est écrit ; laisser vide ce qui n\'est pas dans le texte. ' +
  'Réponds uniquement en JSON : {"official_excerpt": "phrase(s) clés recopiées mot pour mot", "summary": "résumé factuel en français (3 phrases max)", ' +
  '"direct_textile": true|false, "relevance": "elevee|moyenne|faible|aucune", "subsectors": ["..."], "domains": ["..."], ' +
  '"affected_companies": "entreprises visées", "obligations": [{"text": "conditions ou démarches demandées"}], "deadlines": [{"date": "AAAA-MM-JJ", "event": "date limite ou date de l\'événement"}], ' +
  '"impact": "intérêt potentiel pour les entreprises textiles (hypothèse)", "to_validate": ["points à vérifier"]}'

export interface Analysis {
  official_excerpt: string; summary: string; direct_textile: boolean; relevance: 'elevee' | 'moyenne' | 'faible' | 'aucune'
  subsectors: string[]; domains: string[]; affected_companies: string
  obligations: { text: string; article?: string }[]; deadlines: { date: string; event: string; article?: string }[]
  impact: string; to_validate: string[]
}

/** Lit la réponse JSON de l'IA et écarte toute échéance ou citation absente du texte source. */
export function parseAnalysis(raw: string | null | undefined, source: string): Analysis | null {
  const m = raw?.match(/\{[\s\S]*\}/)
  if (!m) return null
  let o: Partial<Analysis>
  try { o = JSON.parse(m[0]) } catch { return null }
  const src = norm(source)
  const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? v as T[] : [])
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const levels = ['elevee', 'moyenne', 'faible', 'aucune']
  // Une date n'est conservée que si son année et son jour figurent dans le texte officiel
  const deadlines = arr<Analysis['deadlines'][number]>(o.deadlines).filter((d) => {
    const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(d?.date)); if (!dm) return false
    return src.includes(` ${dm[1]} `) && src.includes(` ${Number(dm[3])} `)
  })
  // L'extrait officiel doit vraiment provenir du texte (contrôle sur ses premiers mots)
  let excerpt = str(o.official_excerpt)
  const probe = norm(excerpt).trim().split(' ').slice(0, 6).join(' ')
  if (excerpt && probe && !src.includes(` ${probe} `)) excerpt = ''
  return {
    official_excerpt: excerpt, summary: str(o.summary), direct_textile: o.direct_textile === true,
    relevance: (levels.includes(str(o.relevance)) ? str(o.relevance) : 'faible') as Analysis['relevance'],
    subsectors: arr<string>(o.subsectors).map(String).slice(0, 10), domains: arr<string>(o.domains).map(String).slice(0, 10),
    affected_companies: str(o.affected_companies), obligations: arr<Analysis['obligations'][number]>(o.obligations).filter((x) => str(x?.text)).slice(0, 20),
    deadlines, impact: str(o.impact), to_validate: arr<string>(o.to_validate).map(String).slice(0, 10),
  }
}

export async function sha256Hex(data: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

// ---------------------------------------------------------------------
// Pages institutionnelles : liens, APII, Tunisia Textile
// ---------------------------------------------------------------------
export function absUrl(href: string, base: string): string | null {
  try { return new URL(href.trim(), base).toString() } catch { return null }
}

export interface Link { url: string; title: string }
/** Liens d'un fragment HTML ; pour un même lien, l'intitulé le plus long est conservé. */
export function extractLinks(html: string, base: string, filter: (u: string) => boolean = () => true): Link[] {
  const map = new Map<string, string>()
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*"([^"#]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const u = absUrl(m[1], base); if (!u || !filter(u)) continue
    const t = stripTags(m[2]); if ((map.get(u) ?? '').length < t.length || !map.has(u)) map.set(u, t)
  }
  return [...map].map(([url, title]) => ({ url, title }))
}
export const isPdfUrl = (u: string) => /\.pdf($|\?)/i.test(u)

export interface ApiiNews { title: string; text: string; links: Link[] }
/** Page APII : encadrés d'actualité (titre h5) et documents PDF. */
export function parseApiiPage(html: string, base: string): { news: ApiiNews[]; pdfs: Link[] } {
  const news: ApiiNews[] = []
  // Encadrés <table class="box…"> (balises de fermeture parfois mal formées : on découpe sur l'ouverture)
  for (const chunk0 of html.split(/<table class="box\w*">/i).slice(1)) {
    const chunk = chunk0.slice(0, 6000).split(/<\/tabe?l?e?>\s*(?=<table|<\/td|<div|$)/i)[0]
    const h = chunk.match(/<h5>([\s\S]*?)<\/h5>/i); if (!h) continue
    const title = stripTags(h[1]); if (!title) continue
    news.push({ title, text: stripTags(chunk.replace(h[0], '')).slice(0, 5000), links: extractLinks(chunk, base) })
  }
  const pdfs = extractLinks(html, base, isPdfUrl).filter((l) => l.title)
  return { news, pdfs }
}

/** Liens présents sur toutes les pages (menus, colonnes) : à ignorer. */
export function commonUrls(pages: Link[][], min = 3): Set<string> {
  const count = new Map<string, number>()
  for (const p of pages) for (const u of new Set(p.map((l) => l.url))) count.set(u, (count.get(u) ?? 0) + 1)
  return new Set([...count].filter(([, n]) => n >= Math.min(min, pages.length)).map(([u]) => u))
}

export interface TtItem { url: string; title: string; excerpt: string; date: string | null; id: string }
/** Liste Tunisia Textile (actualités, infothèque, agenda, appels d'offres). */
export function parseTtList(html: string): TtItem[] {
  const out: TtItem[] = []
  for (const block of html.split(/class="elemActIndex"/).slice(1)) {
    const a = block.match(/<a href="([^"]+\/view\/[^"]+\/(\d+))"\s*class="linkAct">([\s\S]*?)<\/a>/i); if (!a) continue
    const ex = block.match(/class="textAct">([\s\S]*?)<span[^>]*class="textActdate"/i) ?? block.match(/class="textAct">([\s\S]*?)<\/div>/i)
    const d = block.match(/textActdate">\s*\[\s*(\d{2})-(\d{2})-(\d{4})\s*\]/)
    out.push({ url: a[1], id: a[2], title: stripTags(a[3]), excerpt: ex ? stripTags(ex[1]).replace(/\s*\.\.\.\s*$/, '') : '', date: d ? `${d[3]}-${d[2]}-${d[1]}` : null })
  }
  return out
}
/** Description complète d'une page de détail Tunisia Textile (balise og:description). */
export function ttDescription(html: string): string {
  const m = html.match(/<meta property="og:description" content="([\s\S]*?)"\s*\/?>/i)
  return m ? stripTags(m[1]) : ''
}

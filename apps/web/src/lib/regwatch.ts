// Outils purs de l'interface « Veille réglementaire et institutionnelle ».
export const LEVELS = ['elevee', 'moyenne', 'faible', 'aucune'] as const
export type Level = (typeof LEVELS)[number]
export const VALIDATION = ['a_valider', 'validee', 'corrigee', 'rejetee'] as const
export type Validation = (typeof VALIDATION)[number]

export const DOMAINS = [
  'opportunites', 'fiscalite', 'douanes', 'export_import', 'investissement', 'financement', 'emploi_salaires', 'formation',
  'securite_sociale', 'sante_securite', 'environnement', 'energie', 'normes_qualite', 'accords_commerciaux', 'industrie',
] as const
export const SUBSECTORS = ['textile', 'habillement', 'filature_tissage', 'ennoblissement', 'cuir_chaussure'] as const

export interface RegArticle {
  id: string; position: number; section: string | null; text_type: string | null; text_number: string | null; text_date: string | null
  title: string; title_ar: string | null; page_number: number | null; original_text: string | null; storage_path: string | null
  relevance_score: number; relevance_level: Level; matched_keywords: string[]; domains: string[]; subsectors: string[]
  processing_status: string; created_at: string
  reg_documents: { id: string; kind: string; title: string; publication_number: string | null; publication_date: string | null; original_url: string; storage_path: string | null; reg_sources: { code: string; name: string } | null } | null
}
export interface RegAnalysis {
  id: string; article_id: string; relevance_level: Level; official_excerpt: string | null; ai_summary: string | null; impact_analysis: string | null
  affected_subsectors: string[]; regulatory_domains: string[]; affected_companies: string | null
  obligations: { text?: string; article?: string }[]; deadlines: { date?: string; event?: string }[]; points_to_validate: string[]
  ai_model: string | null; human_validation_status: Validation; validated_at: string | null; validation_note: string | null; created_at: string
}

/** Classe CSS de la pastille de pertinence. */
export function levelClass(l: Level | string): string {
  return l === 'elevee' ? 'bg-red-100 text-red-800' : l === 'moyenne' ? 'bg-amber-100 text-amber-800' : l === 'faible' ? 'bg-sky-100 text-sky-800' : 'bg-gray-100 text-gray-600'
}

/** Niveaux retenus par le filtre : « pertinents » (élevée à faible) ou tous. */
export function levelsFor(filter: 'pertinents' | 'tous' | Level): Level[] {
  if (filter === 'tous') return [...LEVELS]
  if (filter === 'pertinents') return ['elevee', 'moyenne', 'faible']
  return [filter]
}

/** La Tunisie est à UTC+1 toute l'année (pas d'heure d'été). */
export const TUNIS_OFFSET = 1
export const utcToTunis = (hours: number[]) => hours.map((h) => (h + TUNIS_OFFSET) % 24)

/** « 8, 13, 18 » (heure de Tunis) → heures UTC triées ; null si invalide. */
export function parseTunisHours(input: string): number[] | null {
  const parts = input.split(/[,;\s]+/).filter(Boolean)
  if (!parts.length) return []
  const out: number[] = []
  for (const p of parts) {
    if (!/^\d{1,2}$/.test(p)) return null
    const h = Number(p); if (h > 23) return null
    out.push((h - TUNIS_OFFSET + 24) % 24)
  }
  return [...new Set(out)].sort((a, b) => a - b)
}

/** Comptage des textes par domaine (ou sous-secteur), du plus fréquent au moins fréquent. */
export function countBy(rows: { domains?: string[]; subsectors?: string[] }[], key: 'domains' | 'subsectors'): [string, number][] {
  const m = new Map<string, number>()
  for (const r of rows) for (const d of r[key] ?? []) m.set(d, (m.get(d) ?? 0) + 1)
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

/** Une note est exigée pour corriger ou rejeter une analyse. */
export function canSubmitValidation(status: Validation, note: string): boolean {
  if (status === 'a_valider') return false
  return status === 'validee' || note.trim().length >= 5
}

/** Groupement d'une édition du JORT par rubrique (ministère), dans l'ordre du sommaire. */
export function groupBySection<T extends { section: string | null; position: number }>(rows: T[]): [string, T[]][] {
  const m = new Map<string, T[]>()
  for (const r of [...rows].sort((a, b) => a.position - b.position)) {
    const k = r.section ?? '—'; if (!m.has(k)) m.set(k, []); m.get(k)!.push(r)
  }
  return [...m]
}

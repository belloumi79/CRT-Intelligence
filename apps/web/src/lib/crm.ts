// Outils purs des écrans CRM et de l'espace industriel.
export const STAGES = ['prospect', 'contact', 'qualification', 'besoin', 'offre', 'negociation', 'gagne', 'perdu'] as const
export type Stage = (typeof STAGES)[number]
export const OPEN_STAGES: readonly Stage[] = STAGES.filter((s) => s !== 'gagne' && s !== 'perdu')
export const INTERACTION_KINDS = ['appel', 'email', 'reunion', 'visite', 'note'] as const
export const REQUEST_STATUSES = ['nouvelle', 'en_cours', 'repondue', 'close'] as const
export const SIZES = ['1-9', '10-49', '50-199', '200-499', '500+'] as const

export interface Opp { id: string; stage: Stage; estimated_value: number | null }

/** Regroupe les opportunités par étape, dans l'ordre du pipeline. */
export function groupByStage<T extends Opp>(rows: T[]): Record<Stage, T[]> {
  const out = Object.fromEntries(STAGES.map((s) => [s, [] as T[]])) as Record<Stage, T[]>
  for (const r of rows) (out[r.stage] ?? out.prospect).push(r)
  return out
}

/** Valeur totale du pipeline ouvert (hors gagné / perdu). */
export function openPipelineValue(rows: Opp[]): number {
  return Math.round(rows.filter((r) => OPEN_STAGES.includes(r.stage)).reduce((a, r) => a + Number(r.estimated_value ?? 0), 0) * 1000) / 1000
}

/** Taux de transformation : gagnées / (gagnées + perdues), null sans opportunité close. */
export function winRate(rows: Opp[]): number | null {
  const won = rows.filter((r) => r.stage === 'gagne').length
  const lost = rows.filter((r) => r.stage === 'perdu').length
  return won + lost === 0 ? null : Math.round((won / (won + lost)) * 100)
}

/** Étape suivante dans le pipeline (null en fin de parcours). */
export function nextStage(s: Stage): Stage | null {
  const i = OPEN_STAGES.indexOf(s)
  return i < 0 ? null : i === OPEN_STAGES.length - 1 ? 'gagne' : OPEN_STAGES[i + 1]
}

/** Site web normalisé : ajoute https:// si l'utilisateur l'a omis ; rejette tout autre schéma. */
export function normalizeWebsite(v: string): string | null {
  const s = v.trim()
  if (!s) return null
  if (/^https?:\/\//i.test(s)) return s
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return null
  return `https://${s}`
}

/** Une demande en retard : nouvelle depuis plus de N jours ouvrés approximés en jours calendaires. */
export function isOverdue(status: string, createdAt: string, now = new Date(), days = 5): boolean {
  return status === 'nouvelle' && now.getTime() - new Date(createdAt).getTime() > days * 86_400_000
}

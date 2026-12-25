// Radar technologique et publications : constantes et outils purs.
// Les 4 anneaux du schéma correspondent aux 4 niveaux de maturité de la mission.
export const RINGS = ['surveiller', 'evaluer', 'essayer', 'adopter'] as const   // émergent → mature
export type Ring = (typeof RINGS)[number]
export const CONTENT_STATUSES = ['brouillon', 'relecture', 'publie', 'archive'] as const
export const PUB_KINDS = ['bulletin', 'fiche_technologique', 'rapport', 'note_reglementaire', 'etude'] as const

/** Statuts suivants autorisés dans le circuit éditorial (validation humaine avant publication). */
export function nextStatuses(s: string, canPublish: boolean): string[] {
  const map: Record<string, string[]> = { brouillon: ['relecture'], relecture: ['brouillon', 'publie'], publie: ['archive'], archive: ['brouillon'] }
  return (map[s] ?? []).filter((x) => x !== 'publie' || canPublish)
}

export function groupByRing<T extends { ring: string | null }>(rows: T[]): Record<Ring, T[]> {
  const out = Object.fromEntries(RINGS.map((r) => [r, [] as T[]])) as Record<Ring, T[]>
  for (const r of rows) if (r.ring && r.ring in out) out[r.ring as Ring].push(r)
  return out
}

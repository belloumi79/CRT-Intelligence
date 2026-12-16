// Planification des connecteurs : créneaux quotidiens (UTC) et reprise après échec.

export interface Schedulable {
  checks_per_day: number; last_checked_at: string | null; last_success_at: string | null
  config?: { hours_utc?: number[] } | null
}

/** Créneaux UTC : ceux de la configuration, sinon répartis entre 7 h et 19 h UTC. */
export function slotHours(s: Schedulable): number[] {
  const h = s.config?.hours_utc?.filter((x) => Number.isInteger(x) && x >= 0 && x < 24)
  if (h && h.length) return [...h].sort((a, b) => a - b)
  const n = Math.max(1, Math.min(24, s.checks_per_day))
  if (n === 1) return [7]
  return Array.from({ length: n }, (_, i) => Math.round(7 + (i * 12) / (n - 1)))
}

/** Dernier créneau passé (aujourd'hui ou la veille). */
export function lastSlot(s: Schedulable, now: Date): Date {
  const hours = slotHours(s)
  const today = hours.filter((h) => h <= now.getUTCHours()).at(-1)
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), today ?? hours.at(-1)!))
  if (today === undefined) d.setUTCDate(d.getUTCDate() - 1)
  return d
}

/** À exécuter si le dernier créneau n'a pas encore réussi ; nouvel essai au plus une fois toutes les 50 minutes. */
export function dueNow(s: Schedulable, now: Date): boolean {
  const slot = lastSlot(s, now)
  const success = s.last_success_at ? new Date(s.last_success_at) : null
  const checked = s.last_checked_at ? new Date(s.last_checked_at) : null
  if (success && success >= slot) return false
  return !checked || now.getTime() - checked.getTime() >= 50 * 60_000
}

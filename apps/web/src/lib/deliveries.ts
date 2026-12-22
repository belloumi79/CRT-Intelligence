// Outils purs du module « Prestations et heures-homme » (P4).
export const CATEGORIES = ['fes', 'formation', 'assistance_technique', 'diagnostic', 'plan_action', 'essai_laboratoire', 'developpement_produit', 'autre'] as const
export const STATUSES = ['planifiee', 'en_cours', 'realisee', 'annulee'] as const
export const PAYMENT = ['non_facture', 'facture', 'paye_partiel', 'paye', 'annule'] as const

/** Montant TTC arrondi au millime (3 décimales, dinar tunisien). */
export function ttc(amountHt: number, vatRate: number): number {
  return Math.round(amountHt * (1 + vatRate / 100) * 1000) / 1000
}

/** Format TND : 1 234,500 DT (français), 1,234.500 TND (anglais). */
export function formatTnd(v: number | null | undefined, lang: string): string {
  if (v == null) return '—'
  return new Intl.NumberFormat(lang === 'ar' ? 'ar-TN' : lang === 'en' ? 'en-GB' : 'fr-TN', { style: 'currency', currency: 'TND', minimumFractionDigits: 3 }).format(v)
}

/** Premier et dernier jour d'un mois « AAAA-MM ». */
export function monthBounds(month: string): [string, string] {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return [`${month}-01`, `${month}-${String(last).padStart(2, '0')}`]
}

export interface HourRow { staff_id: string; work_date: string; hours: number }
/** Total des heures et nombre de jours travaillés par personne. */
export function hoursByStaff(rows: HourRow[]): Map<string, { hours: number; days: number }> {
  const out = new Map<string, { hours: number; days: Set<string> }>()
  for (const r of rows) {
    const e = out.get(r.staff_id) ?? { hours: 0, days: new Set<string>() }
    e.hours += Number(r.hours); e.days.add(r.work_date); out.set(r.staff_id, e)
  }
  return new Map([...out].map(([k, v]) => [k, { hours: Math.round(v.hours * 100) / 100, days: v.days.size }]))
}

/** Export CSV (séparateur « ; » pour Excel en français), valeurs protégées. */
export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? '' : String(v)
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s            // pas de formule injectée dans Excel
    return /[;"\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
  }
  return '\uFEFF' + [header, ...rows].map((r) => r.map(cell).join(';')).join('\r\n')
}

// Assistant documentaire : construction du contexte et contrôle des citations.
export const EMBED_MODEL = '@cf/baai/bge-m3'
export const LLM_MODEL = '@cf/google/gemma-4-26b-a4b-it'
export const DAILY_LIMIT = 30

export interface Src { id: string; title: string; title_fr: string | null; abstract: string | null; abstract_fr: string | null; url: string | null; doi: string | null; published_on: string | null; similarity: number }

export const SYSTEM = `Tu es l'assistant documentaire de CRT Intelligence (CRT-CETTEX, textile, Tunisie).
Réponds UNIQUEMENT à partir des extraits numérotés fournis. Cite chaque affirmation avec son numéro entre crochets, par exemple [1] ou [2][3].
Si les extraits ne permettent pas de répondre, dis-le clairement et n'invente rien : ni chiffre, ni citation, ni source.
Réponds dans la langue de la question, en 120 à 250 mots, de façon factuelle.`

export function buildContext(sources: Src[]): string {
  return sources.map((s, i) => `[${i + 1}] ${s.title_fr || s.title}${s.published_on ? ` (${s.published_on.slice(0, 4)})` : ''}\n${(s.abstract_fr || s.abstract || '').slice(0, 1200)}`).join('\n\n')
}

/** Retire les citations vers des numéros inexistants ; indique si la réponse cite au moins une source. */
export function sanitizeCitations(answer: string, n: number): { text: string; cited: number[] } {
  const cited = new Set<number>()
  const text = answer.replace(/\[(\d{1,2})\]/g, (m, k) => { const i = Number(k); if (i >= 1 && i <= n) { cited.add(i); return m } return '' })
  return { text: text.trim(), cited: [...cited].sort((a, b) => a - b) }
}

export function cleanQuestion(q: unknown): string | null {
  if (typeof q !== 'string') return null
  const s = q.replace(/\s+/g, ' ').trim()
  return s.length >= 3 && s.length <= 500 ? s : null
}

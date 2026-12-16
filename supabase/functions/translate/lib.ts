// Logique pure de la traduction française (testée par Vitest).

export const MODEL = '@cf/google/gemma-4-26b-a4b-it'
export const MAX_ABSTRACT_CHARS = 3000

export const SYSTEM_PROMPT =
  'Tu es traducteur scientifique et technique spécialisé dans le textile et l\'habillement. ' +
  'Traduis en français le titre et le résumé fournis, fidèlement : n\'ajoute rien, ne résume pas, n\'invente rien. ' +
  'Conserve les sigles, formules chimiques, unités, valeurs numériques et noms propres. ' +
  'Utilise la terminologie textile française usuelle (yarn = fil, fabric = étoffe ou tissu, nonwoven = non-tissé, dyeing = teinture, finishing = ennoblissement). ' +
  'Si le texte est déjà en français, renvoie-le tel quel. ' +
  'Réponds uniquement par un objet JSON : {"title": "...", "abstract": "..."} (abstract vide si aucun résumé).'

const FR_WORDS = [' le ', ' la ', ' les ', ' des ', ' du ', ' une ', ' est ', ' et ', ' pour ', ' dans ', ' sur ', ' avec ', ' par ', ' qui ']
const EN_WORDS = [' the ', ' of ', ' and ', ' for ', ' with ', ' is ', ' are ', ' this ', ' that ', ' from ', ' by ', ' on ']

/** Détection simple du français (pour éviter de traduire inutilement). */
export function looksFrench(text: string): boolean {
  const t = ` ${text.toLowerCase().replace(/[^a-zàâçéèêëîïôûùüÿœ' ]+/g, ' ')} `
  const count = (ws: string[]) => ws.reduce((n, w) => n + (t.split(w).length - 1), 0)
  const fr = count(FR_WORDS), en = count(EN_WORDS)
  return fr >= 2 && fr > en * 1.5
}

export function buildUserPrompt(title: string, abstract: string | null): string {
  const a = abstract ? abstract.slice(0, MAX_ABSTRACT_CHARS) : ''
  return `TITRE : ${title}\nRÉSUMÉ : ${a}`
}

/** Supprime le mot « Abstract » / « Résumé » laissé en tête par certaines sources. */
export function cleanLead(s: string): string {
  return s.replace(/^\s*(abstract|résumé|resume|summary)\s*[:.\-–]?\s+/i, '').trim()
}

/** Extrait {title, abstract} de la réponse du modèle (JSON brut ou entouré de ```json). */
export function parseTranslation(raw: string | null | undefined): { title: string; abstract: string | null } | null {
  if (!raw) return null
  const m = raw.match(/\{[\s\S]*\}/)
  if (!m) return null
  try {
    const o = JSON.parse(m[0]) as { title?: unknown; abstract?: unknown }
    if (typeof o.title !== 'string' || !o.title.trim()) return null
    const abstract = typeof o.abstract === 'string' && o.abstract.trim() ? cleanLead(o.abstract) : null
    return { title: o.title.trim().slice(0, 1000), abstract: abstract?.slice(0, 20000) ?? null }
  } catch {
    return null
  }
}

/** Contrôle de vraisemblance : une traduction anormalement courte ou identique à l'anglais est rejetée. */
export function plausible(srcTitle: string, srcAbstract: string | null, out: { title: string; abstract: string | null }): boolean {
  if (out.title.length < srcTitle.length * 0.5) return false
  if (srcAbstract && srcAbstract.length > 200) {
    if (!out.abstract || out.abstract.length < Math.min(srcAbstract.length, MAX_ABSTRACT_CHARS) * 0.5) return false
    if (!looksFrench(out.abstract)) return false
  }
  return true
}

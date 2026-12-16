// Outils communs aux connecteurs de veille réglementaire.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { getDocumentProxy } from 'npm:unpdf@0.12.1'
import { ANALYSIS_PROMPT, PUBLICATION_PROMPT, normalizeText, parseAnalysis } from './lib.ts'

export const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
export const UA = 'Mozilla/5.0 (compatible; CRT-Intelligence-veille/1.0; CETTEX Tunisie; +https://crt-intelligence.pages.dev)'
export const AI_MODEL = '@cf/google/gemma-4-26b-a4b-it'
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Budget de temps d'une invocation (limite Edge 150 s). */
let deadline = Date.now() + 115_000
export const resetBudget = () => { deadline = Date.now() + 115_000 }
export const timeLeft = () => deadline - Date.now()

export interface Resp { bytes: Uint8Array; type: string; status: number; headers: Headers }
export async function http(url: string, form?: Record<string, string>, extraHeaders: Record<string, string> = {}): Promise<Resp> {
  const res = await fetch(url, {
    method: form ? 'POST' : 'GET',
    headers: { 'User-Agent': UA, ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), ...extraHeaders },
    body: form ? new URLSearchParams(form).toString() : undefined,
    signal: AbortSignal.timeout(45_000),
  })
  return { bytes: new Uint8Array(await res.arrayBuffer()), type: res.headers.get('content-type') ?? '', status: res.status, headers: res.headers }
}

export function isPdf(r: Resp) { return r.bytes.length > 1000 && new TextDecoder().decode(r.bytes.subarray(0, 5)) === '%PDF-' }

/** Texte d'un PDF (au plus maxPages pages pour rester dans la limite CPU). */
export async function pdfText(bytes: Uint8Array, maxPages = 25): Promise<{ pages: number; text: string }> {
  const pdf = await getDocumentProxy(bytes.slice())
  const parts: string[] = []
  for (let i = 1; i <= Math.min(pdf.numPages, maxPages); i++) {
    const page = await pdf.getPage(i)
    const tc = await page.getTextContent()
    parts.push(tc.items.map((it: { str?: string; hasEOL?: boolean }) => (it.str ?? '') + (it.hasEOL ? '\n' : ' ')).join(''))
  }
  return { pages: pdf.numPages, text: normalizeText(parts.join('\n')) }
}

export async function store(path: string, bytes: Uint8Array, type = 'application/pdf') {
  const { error } = await db.storage.from('regulatory').upload(path, bytes, { contentType: type, upsert: true })
  if (error) throw new Error(`Stockage : ${error.message}`)
}

/** Analyse IA facultative : la collecte fonctionne sans elle. Seuls des documents publics sont envoyés. */
export async function analyze(articleId: string, title: string, text: string, kind: 'jort' | 'publication' = 'jort'): Promise<{ relevance: string } | 'skip' | string> {
  const account = Deno.env.get('CF_ACCOUNT_ID'), token = Deno.env.get('CF_AI_TOKEN')
  if (!account || !token) return 'skip'
  if (timeLeft() < 25_000) return 'skip'
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${AI_MODEL}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [
        { role: 'system', content: kind === 'jort' ? ANALYSIS_PROMPT : PUBLICATION_PROMPT },
        { role: 'user', content: `INTITULÉ : ${title}\n\n${kind === 'jort' ? 'TEXTE OFFICIEL (page du JORT)' : 'CONTENU PUBLIÉ'} :\n${text.slice(0, 9000)}` },
      ],
      max_tokens: 1800, temperature: 0.1, chat_template_kwargs: { enable_thinking: false },
    }),
    signal: AbortSignal.timeout(Math.min(90_000, timeLeft() - 5_000)),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || !json.success) return `IA indisponible (${res.status})`
  const content: string | undefined = json.result?.response ?? json.result?.choices?.[0]?.message?.content
  const a = parseAnalysis(content, `${title}\n${text}`)
  if (!a) return 'réponse IA illisible'
  const { error } = await db.from('reg_analyses').insert({
    article_id: articleId, relevance_level: a.relevance, official_excerpt: a.official_excerpt || null, ai_summary: a.summary || null,
    impact_analysis: a.impact || null, affected_subsectors: a.subsectors, regulatory_domains: a.domains,
    affected_companies: a.affected_companies || null, obligations: a.obligations, deadlines: a.deadlines,
    points_to_validate: a.to_validate, ai_model: AI_MODEL, ai_raw: { content, direct_textile: a.direct_textile },
  })
  return error ? error.message : { relevance: a.relevance }
}

/** Une seule alerte par texte (contrainte unique) ; notification immédiate de l'équipe si importante. */
export async function alertTeam(articleId: string, level: 'importante' | 'moyenne', title: string, message: string, prefix = 'JORT') {
  const { data, error } = await db.from('reg_alerts').insert({ article_id: articleId, alert_level: level, title, message }).select('id').maybeSingle()
  if (error || !data || level !== 'importante') return
  const { data: users } = await db.from('user_roles').select('user_id').in('role', ['admin', 'expert', 'veille', 'direction'])
  const ids = [...new Set((users ?? []).map((u) => u.user_id as string))]
  if (ids.length) {
    await db.from('notifications').insert(ids.map((user_id) => ({
      user_id, kind: 'reg_alert', title: `${prefix} : ${title.slice(0, 140)}`, body: message.slice(0, 500), link: '/admin/reglementaire',
    })))
  }
}

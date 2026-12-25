// Edge Function « ask » : recherche sémantique + réponse sourcée (RAG). Connexion requise.
// Les documents visibles sont ceux que la RLS autorise à l'utilisateur. Sans IA disponible,
// la fonction renvoie quand même les passages pertinents (mode déterministe).
import { createClient } from 'npm:@supabase/supabase-js@2'
import { DAILY_LIMIT, EMBED_MODEL, LLM_MODEL, SYSTEM, buildContext, cleanQuestion, sanitizeCitations, type Src } from './lib.ts'

const URL_ = Deno.env.get('SUPABASE_URL')!, ANON = Deno.env.get('SUPABASE_ANON_KEY')!
const admin = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const account = Deno.env.get('CF_ACCOUNT_ID')!, token = Deno.env.get('CF_AI_TOKEN')!
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: cors })

async function ai(model: string, body: unknown) {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || !j.success) throw new Error(`Workers AI ${r.status}`)
  return j.result
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const auth = req.headers.get('Authorization') ?? ''
  const user = createClient(URL_, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const { data: u } = await user.auth.getUser()
  if (!u.user) return json({ error: 'Connexion requise' }, 401)
  const question = cleanQuestion((await req.json().catch(() => ({}))).question)
  if (!question) return json({ error: 'Question invalide (3 à 500 caractères)' }, 400)

  const since = new Date(Date.now() - 86_400_000).toISOString()
  const { count } = await admin.from('assistant_queries').select('id', { count: 'exact', head: true }).eq('user_id', u.user.id).gte('created_at', since)
  if ((count ?? 0) >= DAILY_LIMIT) return json({ error: `Limite de ${DAILY_LIMIT} questions par 24 h atteinte` }, 429)

  let sources: Src[] = []
  try {
    const emb = await ai(EMBED_MODEL, { text: [question] })
    const { data, error } = await user.rpc('match_documents', { query_embedding: JSON.stringify(emb.data[0]), match_count: 6, min_similarity: 0.35 })
    if (error) throw error
    sources = (data ?? []) as Src[]
  } catch (e) { return json({ error: `Recherche indisponible : ${String(e).slice(0, 120)}` }, 503) }

  let answer: string | null = null, cited: number[] = [], model: string | null = null
  if (sources.length) {
    try {
      const r = await ai(LLM_MODEL, { messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: `Extraits :\n${buildContext(sources)}\n\nQuestion : ${question}` }], max_tokens: 700, temperature: 0.2, chat_template_kwargs: { enable_thinking: false } })
      const raw = String(r.response ?? r.choices?.[0]?.message?.content ?? '')
      const s = sanitizeCitations(raw, sources.length)
      if (s.text && s.cited.length) { answer = s.text; cited = s.cited; model = LLM_MODEL }
    } catch { /* mode déterministe : on renvoie les passages seuls */ }
  }
  await admin.from('assistant_queries').insert({ user_id: u.user.id, question, sources: sources.map((s) => s.id), answered: !!answer, model })
  return json({ answer, cited, sources: sources.map((s, i) => ({ n: i + 1, id: s.id, title: s.title_fr || s.title, url: s.url ?? (s.doi ? `https://doi.org/${s.doi}` : null), year: s.published_on?.slice(0, 4) ?? null, similarity: Math.round(s.similarity * 100) / 100, excerpt: (s.abstract_fr || s.abstract || '').slice(0, 300) })) })
})

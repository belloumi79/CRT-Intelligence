// Edge Function « translate » : traduction française des documents collectés.
// Cloudflare Workers AI (quota gratuit de 10 000 neurones/jour, ~14 par document).
// Appelée toutes les 15 minutes par pg_cron. L'original est toujours conservé ;
// l'interface affiche la mention « traduction automatique ».
import { createClient } from 'npm:@supabase/supabase-js@2'
import { buildUserPrompt, looksFrench, MODEL, parseTranslation, plausible, SYSTEM_PROMPT } from './lib.ts'

const BATCH = 9
const CONCURRENCY = 3
const MAX_ATTEMPTS = 3

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const account = Deno.env.get('CF_ACCOUNT_ID')!
const token = Deno.env.get('CF_AI_TOKEN')!

interface Row { id: string; title: string; abstract: string | null; language: string | null; translation_attempts: number }

async function translateOne(d: Row): Promise<string> {
  if (['fr', 'fre', 'fra'].includes((d.language ?? '').toLowerCase()) || looksFrench(`${d.title} ${d.abstract ?? ''}`)) {
    await db.from('documents').update({ translation_status: 'not_needed' }).eq('id', d.id)
    return 'not_needed'
  }
  const attempts = d.translation_attempts + 1
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: buildUserPrompt(d.title, d.abstract) }],
        max_tokens: 2500, temperature: 0.1, chat_template_kwargs: { enable_thinking: false },
      }),
      signal: AbortSignal.timeout(60_000),
    })
    const json = await res.json()
    if (!res.ok || !json.success) {
      const msg = JSON.stringify(json.errors ?? json).slice(0, 300)
      // Quota quotidien épuisé : on s'arrête sans compter de tentative
      if (res.status === 429 || /neuron|quota|limit/i.test(msg)) return 'quota'
      throw new Error(`Workers AI ${res.status} ${msg}`)
    }
    const r = json.result
    const content: string | undefined = r?.response ?? r?.choices?.[0]?.message?.content
    const out = parseTranslation(content)
    if (!out || !plausible(d.title, d.abstract, out)) throw new Error('traduction invalide ou incomplète')
    await db.from('documents').update({
      title_fr: out.title, abstract_fr: out.abstract, translation_status: 'done',
      translation_model: MODEL, translated_at: new Date().toISOString(), translation_attempts: attempts,
    }).eq('id', d.id)
    return 'done'
  } catch (e) {
    await db.from('documents').update({
      translation_attempts: attempts, translation_status: attempts >= MAX_ATTEMPTS ? 'failed' : 'pending',
    }).eq('id', d.id)
    return `error: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200)
  }
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('COLLECT_SECRET')
  if (!secret || req.headers.get('x-collect-secret') !== secret) {
    return new Response(JSON.stringify({ error: 'non autorisé' }), { status: 401 })
  }
  if (!account || !token) return new Response(JSON.stringify({ error: 'Workers AI non configuré' }), { status: 500 })

  // Priorité par pertinence (les documents à relire ont les scores les plus hauts)
  const { data, error } = await db.from('documents')
    .select('id, title, abstract, language, translation_attempts')
    .eq('translation_status', 'pending')
    .order('relevance', { ascending: false, nullsFirst: false })
    .limit(BATCH)
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 })

  const rows = (data ?? []) as Row[]
  const results: string[] = []
  for (let i = 0; i < rows.length; i += CONCURRENCY) {
    const chunk = await Promise.all(rows.slice(i, i + CONCURRENCY).map(translateOne))
    results.push(...chunk)
    if (chunk.includes('quota')) break
  }
  return new Response(JSON.stringify({ processed: results.length, results }), { headers: { 'Content-Type': 'application/json' } })
})

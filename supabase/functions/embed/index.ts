// Edge Function « embed » : vecteurs bge-m3 des documents (Workers AI gratuit), par lots, toutes les 15 min.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { EMBED_MODEL, embedText, hash } from './lib.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const account = Deno.env.get('CF_ACCOUNT_ID')!, token = Deno.env.get('CF_AI_TOKEN')!
const BATCH = 40

Deno.serve(async (req) => {
  const secret = Deno.env.get('COLLECT_SECRET')
  if (!secret || req.headers.get('x-collect-secret') !== secret) return new Response('unauthorized', { status: 401 })
  const { data: done } = await db.from('document_embeddings').select('document_id,content_hash')
  const known = new Map((done ?? []).map((r) => [r.document_id, r.content_hash]))
  const { data: docs, error } = await db.from('documents').select('id,title,title_fr,abstract,abstract_fr,keywords')
    .not('status', 'in', '(rejected,archived)').order('created_at', { ascending: false }).limit(2000)
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 })
  const todo: { id: string; text: string; h: string }[] = []
  for (const d of docs ?? []) {
    const text = embedText(d); const h = await hash(text)
    if (known.get(d.id) !== h) todo.push({ id: d.id, text, h })
    if (todo.length >= BATCH) break
  }
  if (!todo.length) return Response.json({ ok: true, embedded: 0 })
  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${EMBED_MODEL}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: todo.map((x) => x.text) }), signal: AbortSignal.timeout(60_000),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok || !json.success) return Response.json({ ok: false, status: res.status, error: JSON.stringify(json.errors ?? json).slice(0, 300) })
  const vecs: number[][] = json.result.data
  const rows = todo.map((x, i) => ({ document_id: x.id, embedding: JSON.stringify(vecs[i]), content_hash: x.h, model: EMBED_MODEL }))
  const { error: upErr } = await db.from('document_embeddings').upsert(rows)
  return Response.json({ ok: !upErr, embedded: upErr ? 0 : rows.length, error: upErr?.message })
})

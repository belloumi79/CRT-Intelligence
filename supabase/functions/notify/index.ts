// Edge Function « notify » : e-mails Brevo (API transactionnelle, plan gratuit).
// mode=immediate (toutes les 10 min) : notifications non lues, regroupées par utilisateur.
// mode=digest (7 h, heure de Tunis) : résumé quotidien selon les domaines suivis.
// Sans doublon : notifications réservées atomiquement, résumé protégé par une clé unique par jour.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { DAILY_CAP, digestKey, headings, lang, matchesCategories, renderEmail, type Item, type Section } from './lib.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const BREVO_KEY = Deno.env.get('BREVO_API_KEY') ?? ''
const SENDER = { email: Deno.env.get('MAIL_FROM') ?? 'salsa3abou@gmail.com', name: Deno.env.get('MAIL_FROM_NAME') ?? 'CRT Intelligence' }

interface Recipient { user_id: string; email: string; language: string; immediate: boolean; daily_digest: boolean; category_ids: string[]; include_regulatory: boolean; unsubscribe_token: string; is_staff: boolean }

async function sentToday(): Promise<number> {
  const since = new Date(Date.now() - 86_400_000).toISOString()
  const { count } = await db.from('email_outbox').select('id', { count: 'exact', head: true }).eq('status', 'sent').gte('sent_at', since)
  return count ?? 0
}

async function send(r: Recipient, subject: string, html: string, text: string): Promise<string> {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': BREVO_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ sender: SENDER, to: [{ email: r.email }], subject, htmlContent: html, textContent: text, tags: ['crt-intelligence'] }),
    signal: AbortSignal.timeout(20_000),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`Brevo ${res.status} ${JSON.stringify(body).slice(0, 200)}`)
  return String(body.messageId ?? '')
}

async function deliver(r: Recipient, kind: 'immediate' | 'digest', key: string, sections: Section[], ids: string[] = []) {
  const l = lang(r.language)
  const m = renderEmail(l, kind, sections, r.unsubscribe_token)
  const { data: row, error } = await db.from('email_outbox').insert({ user_id: r.user_id, dedupe_key: key, kind, subject: m.subject, notification_ids: ids }).select('id').single()
  if (error) return 'duplicate'                     // clé déjà utilisée : déjà envoyé
  try {
    const id = await send(r, m.subject, m.html, m.text)
    await db.from('email_outbox').update({ status: 'sent', sent_at: new Date().toISOString(), provider_id: id, attempts: 1 }).eq('id', row.id)
    return 'sent'
  } catch (e) {
    await db.from('email_outbox').update({ status: 'failed', attempts: 1, last_error: String(e).slice(0, 500) }).eq('id', row.id)
    if (ids.length) await db.from('notifications').update({ emailed_at: null }).in('id', ids)   // nouvel essai au prochain passage
    return 'failed'
  }
}

async function runImmediate(recipients: Recipient[], budget: number) {
  const out = { sent: 0, failed: 0, skipped: 0 }
  for (const r of recipients.filter((x) => x.immediate)) {
    if (out.sent >= budget) break
    const { data } = await db.rpc('claim_notifications_for_email', { p_user: r.user_id, p_limit: 20 })
    const notifs = (data ?? []) as { id: string; title: string; body: string | null; link: string | null }[]
    if (!notifs.length) continue
    const ids = notifs.map((n) => n.id)
    const key = `n:${[...ids].sort().join(',')}`.slice(0, 900)
    const items: Item[] = notifs.map((n) => ({ title: n.title, body: n.body, link: n.link }))
    const res = await deliver(r, 'immediate', key, [{ heading: headings(lang(r.language)).notifs, items }], ids)
    out[res === 'sent' ? 'sent' : res === 'failed' ? 'failed' : 'skipped']++
  }
  return out
}

async function runDigest(recipients: Recipient[], budget: number) {
  const out = { sent: 0, failed: 0, skipped: 0, empty: 0 }
  const since = new Date(Date.now() - 86_400_000).toISOString()
  const { data: docs } = await db.from('documents').select('id,title,title_fr,url,published_on,document_categories(category_id)')
    .eq('status', 'published').gte('portal_published_at', since).order('portal_published_at', { ascending: false }).limit(50)
  const { data: regs } = await db.from('reg_analyses').select('id,ai_summary,validated_at,reg_articles(title)')
    .in('human_validation_status', ['validee', 'corrigee']).gte('validated_at', since).limit(30)
  for (const r of recipients.filter((x) => x.daily_digest)) {
    if (out.sent >= budget) break
    const l = lang(r.language); const h = headings(l)
    const docItems: Item[] = (docs ?? []).filter((d: any) => matchesCategories((d.document_categories ?? []).map((c: any) => c.category_id), r.category_ids))
      .slice(0, 15).map((d: any) => ({ title: (l === 'fr' && d.title_fr) || d.title, link: d.url ?? '/veille', meta: d.published_on }))
    const regItems: Item[] = r.include_regulatory ? (regs ?? []).slice(0, 10).map((a: any) => ({ title: a.reg_articles?.title ?? '—', body: a.ai_summary?.slice(0, 280), link: '/reglementation' })) : []
    const { count: unread } = await db.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', r.user_id).is('read_at', null)
    const notifItems: Item[] = unread ? [{ title: `${unread}`, link: r.is_staff ? '/admin' : '/espace' }] : []
    if (!docItems.length && !regItems.length && !notifItems.length) { out.empty++; continue }
    const res = await deliver(r, 'digest', digestKey(r.user_id), [{ heading: h.docs, items: docItems }, { heading: h.reg, items: regItems }, { heading: h.notifs, items: notifItems }])
    out[res === 'sent' ? 'sent' : res === 'failed' ? 'failed' : 'skipped']++
  }
  return out
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('COLLECT_SECRET')
  if (!secret || req.headers.get('x-collect-secret') !== secret) return new Response('unauthorized', { status: 401 })
  if (!BREVO_KEY) return Response.json({ ok: false, reason: 'BREVO_API_KEY manquant : aucun e-mail envoyé' })
  const m = new URL(req.url).searchParams.get('mode')
  if (m === 'check') {   // vérification de la clé et de l'expéditeur, sans envoi
    const h = { 'api-key': BREVO_KEY, Accept: 'application/json' }
    const acc = await fetch('https://api.brevo.com/v3/account', { headers: h }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => ({})) }))
    const snd = await fetch('https://api.brevo.com/v3/senders', { headers: h }).then(async (r) => r.json().catch(() => ({})))
    return Response.json({ ok: acc.status === 200, status: acc.status, error: acc.status === 200 ? undefined : acc.body?.message,
      plan: (acc.body?.plan ?? []).map((p: any) => ({ type: p.type, credits: p.credits })),
      sender: SENDER.email, senders: (snd?.senders ?? []).map((x: any) => ({ email: x.email, active: x.active })) })
  }
  if (m === 'test') {    // e-mail de test, envoyé uniquement à l'adresse expéditrice (administratrice)
    const me = { email: SENDER.email } as Recipient
    const t = renderEmail('fr', 'immediate', [{ heading: 'Test', items: [{ title: 'Les notifications e-mail de CRT Intelligence fonctionnent.', link: '/compte' }] }], '00000000-0000-0000-0000-000000000000')
    try { return Response.json({ ok: true, to: me.email, messageId: await send(me, `[Test] ${t.subject}`, t.html, t.text) }) }
    catch (e) { return Response.json({ ok: false, error: String(e) }) }
  }
  const mode = m === 'digest' ? 'digest' : 'immediate'
  const budget = DAILY_CAP - (await sentToday())
  if (budget <= 0) return Response.json({ ok: true, mode, reason: 'quota quotidien atteint' })
  const { data, error } = await db.rpc('email_recipients')
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 })
  const recipients = (data ?? []) as Recipient[]
  const result = mode === 'digest' ? await runDigest(recipients, budget) : await runImmediate(recipients, budget)
  return Response.json({ ok: true, mode, recipients: recipients.length, ...result })
})

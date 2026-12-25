// Fonctions pures de la fonction « notify » (e-mails Brevo).
export const SITE = 'https://crt-intelligence.pages.dev'
export const DAILY_CAP = 280            // plan gratuit Brevo : 300 e-mails / jour, marge de sécurité
export type Lang = 'fr' | 'en' | 'ar'

const T = {
  fr: { hello: 'Bonjour,', immediate: 'Nouvelles notifications', digest: 'Votre résumé quotidien CRT Intelligence', docs: 'Nouveautés de la veille', reg: 'Textes réglementaires validés', notifs: 'Notifications non lues', open: 'Ouvrir la plateforme', manage: 'Gérer mes préférences', unsub: 'Se désinscrire des e-mails', why: 'Vous recevez cet e-mail car vous avez activé les notifications sur CRT Intelligence (CRT-CETTEX).', auto: 'Contenu issu de la veille automatique, à vérifier à la source.' },
  en: { hello: 'Hello,', immediate: 'New notifications', digest: 'Your CRT Intelligence daily digest', docs: 'New in technology watch', reg: 'Validated regulatory texts', notifs: 'Unread notifications', open: 'Open the platform', manage: 'Manage my preferences', unsub: 'Unsubscribe from emails', why: 'You receive this email because you turned on notifications on CRT Intelligence (CRT-CETTEX).', auto: 'Content from automated watch, to be checked at the source.' },
  ar: { hello: 'مرحبًا،', immediate: 'إشعارات جديدة', digest: 'ملخصك اليومي من CRT Intelligence', docs: 'جديد اليقظة التكنولوجية', reg: 'نصوص ترتيبية مصادق عليها', notifs: 'إشعارات غير مقروءة', open: 'فتح المنصة', manage: 'إدارة تفضيلاتي', unsub: 'إلغاء الاشتراك في الرسائل', why: 'تتلقى هذه الرسالة لأنك فعّلت الإشعارات على منصة CRT Intelligence (CRT-CETTEX).', auto: 'محتوى من اليقظة الآلية، يُرجى التثبت منه في المصدر.' },
} as const

export const lang = (l: string | null | undefined): Lang => (l === 'en' || l === 'ar' ? l : 'fr')

export function esc(s: string | null | undefined): string {
  return (s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))
}

/** Lien sûr : seuls les liens internes (« /… ») ou https sont acceptés. */
export function safeLink(link: string | null | undefined): string {
  if (!link) return SITE
  if (link.startsWith('/') && !link.startsWith('//')) return SITE + link
  return /^https:\/\//i.test(link) ? link : SITE
}

export interface Item { title: string; body?: string | null; link?: string | null; meta?: string | null }
export interface Section { heading: string; items: Item[] }

function sectionHtml(s: Section): string {
  if (!s.items.length) return ''
  const li = s.items.map((i) => `<li style="margin:0 0 10px"><a href="${esc(safeLink(i.link))}" style="color:#0f3d3e;font-weight:600">${esc(i.title)}</a>${i.meta ? `<br><span style="color:#667;font-size:12px">${esc(i.meta)}</span>` : ''}${i.body ? `<br><span style="font-size:13px">${esc(i.body)}</span>` : ''}</li>`).join('')
  return `<h2 style="font-size:16px;margin:20px 0 8px">${esc(s.heading)}</h2><ul style="padding-inline-start:18px;margin:0">${li}</ul>`
}

export function renderEmail(l: Lang, kind: 'immediate' | 'digest', sections: Section[], unsubscribeToken: string): { subject: string; html: string; text: string } {
  const t = T[l]
  const count = sections.reduce((a, s) => a + s.items.length, 0)
  const subject = kind === 'digest' ? t.digest : `${t.immediate} (${count})`
  const dir = l === 'ar' ? 'rtl' : 'ltr'
  const unsub = `${SITE}/desinscription?t=${encodeURIComponent(unsubscribeToken)}`
  const html = `<!doctype html><html lang="${l}" dir="${dir}"><body style="font-family:Arial,sans-serif;color:#1d2433;background:#f6f4ef;margin:0;padding:20px">
<div style="max-width:600px;margin:auto;background:#fff;border-radius:8px;padding:24px">
<p style="font-size:12px;letter-spacing:2px;color:#0f3d3e;margin:0">CRT INTELLIGENCE · CRT-CETTEX</p>
<h1 style="font-size:20px">${esc(subject)}</h1><p>${esc(t.hello)}</p>
${sections.map(sectionHtml).join('')}
${kind === 'digest' ? `<p style="font-size:12px;color:#667">${esc(t.auto)}</p>` : ''}
<p style="margin-top:24px"><a href="${SITE}" style="background:#0f3d3e;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">${esc(t.open)}</a></p>
<hr style="border:none;border-top:1px solid #e5e1d8;margin:24px 0">
<p style="font-size:12px;color:#667">${esc(t.why)}<br><a href="${SITE}/compte">${esc(t.manage)}</a> · <a href="${esc(unsub)}">${esc(t.unsub)}</a></p>
</div></body></html>`
  const text = [subject, '', ...sections.flatMap((s) => s.items.length ? [s.heading, ...s.items.map((i) => `- ${i.title} ${safeLink(i.link)}`), ''] : []), `${t.manage}: ${SITE}/compte`, `${t.unsub}: ${unsub}`].join('\n')
  return { subject, html, text }
}

export const headings = (l: Lang) => ({ docs: T[l].docs, reg: T[l].reg, notifs: T[l].notifs })

/** Garde les documents dont au moins une catégorie est suivie (liste vide = tout). */
export function matchesCategories(docCats: string[], followed: string[]): boolean {
  return followed.length === 0 || docCats.some((c) => followed.includes(c))
}

/** Clé de résumé quotidien, sur la date de Tunis (UTC+1, sans heure d'été). */
export function digestKey(userId: string, now = new Date()): string {
  const tunis = new Date(now.getTime() + 3_600_000).toISOString().slice(0, 10)
  return `digest:${userId}:${tunis}`
}

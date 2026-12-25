// Texte indexé d'un document et empreinte pour détecter les changements.
export const EMBED_MODEL = '@cf/baai/bge-m3'
export function embedText(d: { title: string; title_fr?: string | null; abstract?: string | null; abstract_fr?: string | null; keywords?: string[] | null }): string {
  const parts = [d.title_fr || d.title, d.title_fr && d.title_fr !== d.title ? d.title : '', d.abstract_fr || d.abstract || '', (d.keywords ?? []).join(', ')]
  return parts.filter(Boolean).join('\n').slice(0, 6000)
}
export async function hash(s: string): Promise<string> {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

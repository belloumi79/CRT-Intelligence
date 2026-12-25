import { describe, expect, it } from 'vitest'
import { digestKey, esc, lang, matchesCategories, renderEmail, safeLink, SITE } from './lib.ts'

describe('notify', () => {
  it('échappe le HTML', () => { expect(esc('<b>"x"&</b>')).toBe('&lt;b&gt;&quot;x&quot;&amp;&lt;/b&gt;') })
  it('liens sûrs uniquement', () => {
    expect(safeLink('/espace')).toBe(`${SITE}/espace`)
    expect(safeLink('//evil.com')).toBe(SITE)
    expect(safeLink('javascript:alert(1)')).toBe(SITE)
    expect(safeLink('https://doi.org/10.1/x')).toBe('https://doi.org/10.1/x')
  })
  it('langue par défaut', () => { expect(lang('ar')).toBe('ar'); expect(lang(null)).toBe('fr'); expect(lang('de')).toBe('fr') })
  it('catégories suivies', () => {
    expect(matchesCategories(['a'], [])).toBe(true)
    expect(matchesCategories(['a', 'b'], ['b'])).toBe(true)
    expect(matchesCategories(['a'], ['c'])).toBe(false)
  })
  it('clé quotidienne à l’heure de Tunis', () => {
    expect(digestKey('u', new Date('2026-12-25T23:30:00Z'))).toBe('digest:u:2026-12-26')
    expect(digestKey('u', new Date('2026-12-25T06:00:00Z'))).toBe('digest:u:2026-12-25')
  })
  it('e-mail : sujet, désinscription, arabe en RTL, injection neutralisée', () => {
    const m = renderEmail('ar', 'immediate', [{ heading: 'H', items: [{ title: '<script>x</script>', link: '/espace' }] }], 'tok-1')
    expect(m.subject).toContain('(1)')
    expect(m.html).toContain('dir="rtl"')
    expect(m.html).toContain('/desinscription?t=tok-1')
    expect(m.html).not.toContain('<script>')
    expect(m.text).toContain('/desinscription?t=tok-1')
  })
})

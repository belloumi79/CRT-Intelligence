import fr from './locales/fr.json'
import en from './locales/en.json'
import ar from './locales/ar.json'
import i18n from '.'

function keys(o: Record<string, unknown>, p = ''): string[] {
  return Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === 'object' ? keys(v as Record<string, unknown>, `${p}${k}.`) : [`${p}${k}`])
}

describe('i18n', () => {
  it('les trois langues ont exactement les mêmes clés', () => {
    expect(keys(en).sort()).toEqual(keys(fr).sort())
    expect(keys(ar).sort()).toEqual(keys(fr).sort())
  })
  it("l'arabe passe le document en RTL", async () => {
    await i18n.changeLanguage('ar')
    expect(document.documentElement.dir).toBe('rtl')
    await i18n.changeLanguage('fr')
    expect(document.documentElement.dir).toBe('ltr')
  })
})

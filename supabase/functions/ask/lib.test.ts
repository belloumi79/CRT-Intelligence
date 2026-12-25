import { describe, expect, it } from 'vitest'
import { buildContext, cleanQuestion, sanitizeCitations } from './lib.ts'
describe('ask', () => {
  it('citations inventées retirées', () => {
    const r = sanitizeCitations('Le PET se recycle [1][7]. Voir [2].', 3)
    expect(r.text).toBe('Le PET se recycle [1]. Voir [2].'); expect(r.cited).toEqual([1, 2])
  })
  it('aucune citation valide', () => { expect(sanitizeCitations('Réponse sans source [9]', 2).cited).toEqual([]) })
  it('question nettoyée', () => { expect(cleanQuestion('  a  b  ')).toBe('a b'); expect(cleanQuestion('x')).toBeNull(); expect(cleanQuestion(42)).toBeNull() })
  it('contexte numéroté', () => {
    const c = buildContext([{ id: '1', title: 'T', title_fr: 'Titre', abstract: 'A', abstract_fr: null, url: null, doi: null, published_on: '2025-03-01', similarity: 0.8 }])
    expect(c).toContain('[1] Titre (2025)'); expect(c).toContain('A')
  })
})

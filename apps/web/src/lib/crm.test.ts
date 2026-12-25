import { groupByStage, isOverdue, nextStage, normalizeWebsite, openPipelineValue, winRate } from './crm'

describe('CRM', () => {
  const rows = [
    { id: '1', stage: 'prospect' as const, estimated_value: 1000 },
    { id: '2', stage: 'offre' as const, estimated_value: 2500.5 },
    { id: '3', stage: 'gagne' as const, estimated_value: 9000 },
    { id: '4', stage: 'perdu' as const, estimated_value: null },
  ]
  it('regroupe par étape', () => {
    const g = groupByStage(rows)
    expect(g.prospect).toHaveLength(1); expect(g.gagne).toHaveLength(1); expect(g.negociation).toHaveLength(0)
  })
  it('valeur du pipeline ouvert', () => { expect(openPipelineValue(rows)).toBe(3500.5) })
  it('taux de transformation', () => { expect(winRate(rows)).toBe(50); expect(winRate([rows[0]])).toBeNull() })
  it('étape suivante', () => { expect(nextStage('prospect')).toBe('contact'); expect(nextStage('negociation')).toBe('gagne'); expect(nextStage('gagne')).toBeNull() })
  it('site web', () => {
    expect(normalizeWebsite('exemple.tn')).toBe('https://exemple.tn')
    expect(normalizeWebsite('http://a.tn')).toBe('http://a.tn')
    expect(normalizeWebsite('javascript:alert(1)')).toBeNull()
    expect(normalizeWebsite('  ')).toBeNull()
  })
  it('demande en retard', () => {
    const now = new Date('2026-12-25T12:00:00Z')
    expect(isOverdue('nouvelle', '2026-12-15T12:00:00Z', now)).toBe(true)
    expect(isOverdue('en_cours', '2026-12-15T12:00:00Z', now)).toBe(false)
    expect(isOverdue('nouvelle', '2026-12-24T12:00:00Z', now)).toBe(false)
  })
})

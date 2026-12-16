import { canSubmitValidation, countBy, groupBySection, levelsFor, parseTunisHours, utcToTunis } from './regwatch'

describe('veille réglementaire : outils de l’interface', () => {
  it('heures de Tunis ↔ UTC (UTC+1, sans heure d’été)', () => {
    expect(utcToTunis([7, 12, 17, 23])).toEqual([8, 13, 18, 0])
    expect(parseTunisHours('8, 13,18')).toEqual([7, 12, 17])
    expect(parseTunisHours('0')).toEqual([23])
    expect(parseTunisHours('25')).toBeNull()
    expect(parseTunisHours('8h')).toBeNull()
  })
  it('filtre de pertinence', () => {
    expect(levelsFor('pertinents')).toEqual(['elevee', 'moyenne', 'faible'])
    expect(levelsFor('tous')).toHaveLength(4)
    expect(levelsFor('moyenne')).toEqual(['moyenne'])
  })
  it('comptage par domaine, du plus fréquent au moins fréquent', () => {
    expect(countBy([{ domains: ['fiscalite', 'douanes'] }, { domains: ['douanes'] }, {}], 'domains')).toEqual([['douanes', 2], ['fiscalite', 1]])
  })
  it('une note est exigée pour corriger ou rejeter', () => {
    expect(canSubmitValidation('validee', '')).toBe(true)
    expect(canSubmitValidation('corrigee', '')).toBe(false)
    expect(canSubmitValidation('rejetee', 'Texte hors sujet')).toBe(true)
    expect(canSubmitValidation('a_valider', 'x')).toBe(false)
  })
  it('édition du JORT groupée par ministère dans l’ordre du sommaire', () => {
    const g = groupBySection([{ section: 'B', position: 3 }, { section: 'A', position: 1 }, { section: 'B', position: 2 }])
    expect(g.map(([s, l]) => [s, l.map((x) => x.position)])).toEqual([['A', [1]], ['B', [2, 3]]])
  })
})

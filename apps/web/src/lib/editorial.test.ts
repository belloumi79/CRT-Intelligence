import { groupByRing, nextStatuses } from './editorial'
describe('éditorial', () => {
  it('circuit de validation', () => {
    expect(nextStatuses('brouillon', true)).toEqual(['relecture'])
    expect(nextStatuses('relecture', false)).toEqual(['brouillon'])
    expect(nextStatuses('relecture', true)).toEqual(['brouillon', 'publie'])
    expect(nextStatuses('publie', true)).toEqual(['archive'])
  })
  it('regroupe par anneau, ignore les non classées', () => {
    const g = groupByRing([{ ring: 'adopter' }, { ring: null }, { ring: 'surveiller' }, { ring: 'adopter' }])
    expect(g.adopter).toHaveLength(2); expect(g.surveiller).toHaveLength(1); expect(g.essayer).toHaveLength(0)
  })
})

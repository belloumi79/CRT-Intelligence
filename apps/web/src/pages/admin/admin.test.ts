import { nextActions } from './Documents'
import { isValidSourceUrl } from './Sources'

describe('workflow éditorial', () => {
  it('la veille peut seulement rejeter un document à relire', () => {
    expect(nextActions('to_review', false)).toEqual(['rejected'])
  })
  it("un expert valide puis publie", () => {
    expect(nextActions('to_review', true)).toEqual(['validated', 'rejected'])
    expect(nextActions('validated', true)).toEqual(['published'])
    expect(nextActions('validated', false)).toEqual([])
  })
  it('un document publié peut être archivé', () => {
    expect(nextActions('published', true)).toEqual(['archived'])
  })
})

describe('sources', () => {
  it('accepte uniquement http(s)', () => {
    expect(isValidSourceUrl('https://api.crossref.org/works')).toBe(true)
    expect(isValidSourceUrl('javascript:alert(1)')).toBe(false)
    expect(isValidSourceUrl('pas une url')).toBe(false)
  })
})

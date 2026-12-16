import { describe, expect, it } from 'vitest'
import { buildUserPrompt, cleanLead, looksFrench, parseTranslation, plausible } from './lib'

describe('traduction', () => {
  it('détecte le français et l’anglais', () => {
    expect(looksFrench('Le recyclage des fibres de polyester est étudié dans la filière pour les entreprises.')).toBe(true)
    expect(looksFrench('The recycling of polyester fibres is studied for the textile industry and its partners.')).toBe(false)
    expect(looksFrench('Textile')).toBe(false)
  })
  it('extrait le JSON, même entouré de ```json', () => {
    const raw = '```json\n{\n "title": "Fils de carbone",\n "abstract": "Résumé L\'analyse de la marche."\n}\n```'
    expect(parseTranslation(raw)).toEqual({ title: 'Fils de carbone', abstract: "L'analyse de la marche." })
    expect(parseTranslation('pas de json')).toBeNull()
    expect(parseTranslation('{"title": ""}')).toBeNull()
    expect(parseTranslation('{"title": "T", "abstract": ""}')).toEqual({ title: 'T', abstract: null })
  })
  it('nettoie le mot de tête', () => {
    expect(cleanLead('Abstract The study')).toBe('The study')
    expect(cleanLead('Résumé : Le texte')).toBe('Le texte')
    expect(cleanLead('Résumés multiples')).toBe('Résumés multiples')
  })
  it('rejette une traduction tronquée ou restée en anglais', () => {
    const src = 'The recycling of polyester fibres is studied for the textile industry. '.repeat(5)
    expect(plausible('Polyester recycling', src, { title: 'Recyclage du polyester', abstract: 'Le recyclage des fibres de polyester est étudié pour la filière textile. '.repeat(5) })).toBe(true)
    expect(plausible('Polyester recycling', src, { title: 'Recyclage du polyester', abstract: 'Le recyclage.' })).toBe(false)
    expect(plausible('Polyester recycling', src, { title: 'Recyclage du polyester', abstract: src })).toBe(false)
    expect(plausible('A long english title here', null, { title: 'Court', abstract: null })).toBe(false)
  })
  it('tronque le résumé envoyé au modèle', () => {
    expect(buildUserPrompt('T', 'x'.repeat(5000)).length).toBeLessThan(3100)
  })
})

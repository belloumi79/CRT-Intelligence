import { hoursByStaff, monthBounds, toCsv, ttc } from './deliveries'

describe('prestations et heures-homme', () => {
  it('TTC au millime', () => {
    expect(ttc(1000, 19)).toBe(1190)
    expect(ttc(123.457, 19)).toBe(146.914)
  })
  it('bornes du mois', () => {
    expect(monthBounds('2026-02')).toEqual(['2026-02-01', '2026-02-28'])
    expect(monthBounds('2026-12')).toEqual(['2026-12-01', '2026-12-31'])
  })
  it('heures et jours par personne', () => {
    const m = hoursByStaff([{ staff_id: 'a', work_date: '2026-12-01', hours: 4 }, { staff_id: 'a', work_date: '2026-12-01', hours: 3.5 }, { staff_id: 'a', work_date: '2026-12-02', hours: 8 }])
    expect(m.get('a')).toEqual({ hours: 15.5, days: 2 })
  })
  it('CSV protégé contre les formules', () => {
    const csv = toCsv(['Nom', 'Montant'], [['=HYPERLINK("x")', 12], ['Société; "A"', null]])
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
    expect(csv).toContain('"Société; ""A"""')
  })
})

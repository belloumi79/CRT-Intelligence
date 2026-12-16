import { can, isAppRole, isStaff } from './roles'

describe('roles', () => {
  it('reconnaît les rôles valides', () => {
    expect(isAppRole('admin')).toBe(true)
    expect(isAppRole('superuser')).toBe(false)
    expect(isAppRole(42)).toBe(false)
  })
  it("un industriel n'accède pas à l'administration", () => {
    expect(can(['industriel'], 'admin.access')).toBe(false)
    expect(isStaff(['industriel', 'partenaire'])).toBe(false)
  })
  it('seul l’admin gère les utilisateurs', () => {
    expect(can(['admin'], 'users.manage')).toBe(true)
    expect(can(['direction', 'expert', 'veille', 'crm'], 'users.manage')).toBe(false)
  })
  it('la veille gère la taxonomie', () => {
    expect(can(['veille'], 'categories.manage')).toBe(true)
    expect(can(['crm'], 'categories.manage')).toBe(false)
  })
})

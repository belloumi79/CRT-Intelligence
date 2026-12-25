export const APP_ROLES = ['admin', 'direction', 'expert', 'veille', 'crm', 'industriel', 'partenaire'] as const
export type AppRole = (typeof APP_ROLES)[number]

export const STAFF_ROLES: readonly AppRole[] = ['admin', 'direction', 'expert', 'veille', 'crm']

/** Permissions applicatives (miroir de la RLS ; la RLS reste l'autorité). */
export const PERMISSIONS = {
  'admin.access': STAFF_ROLES,
  'users.manage': ['admin'],
  'categories.manage': ['admin', 'veille', 'expert'],
  'settings.manage': ['admin'],
  'audit.read': ['admin', 'direction'],
  'dashboard.read': ['admin', 'direction'],
  'sources.manage': ['admin', 'veille'],
  'documents.review': ['admin', 'veille', 'expert', 'direction'],
  'documents.publish': ['admin', 'expert', 'direction'],
  'companies.manage': ['admin', 'crm', 'direction'],
  'regwatch.read': STAFF_ROLES,
  'deliveries.read': ['admin', 'crm', 'direction', 'expert'],
  'billing.manage': ['admin', 'crm', 'direction'],
  'editorial.write': ['admin', 'expert', 'direction', 'veille'],
  'crm.read': ['admin', 'crm', 'direction', 'expert'],
} as const satisfies Record<string, readonly AppRole[]>

export type Permission = keyof typeof PERMISSIONS

export function isAppRole(value: unknown): value is AppRole {
  return typeof value === 'string' && (APP_ROLES as readonly string[]).includes(value)
}

export function can(roles: readonly AppRole[], permission: Permission): boolean {
  const allowed = PERMISSIONS[permission] as readonly AppRole[]
  return roles.some((r) => allowed.includes(r))
}

export function isStaff(roles: readonly AppRole[]): boolean {
  return roles.some((r) => STAFF_ROLES.includes(r))
}

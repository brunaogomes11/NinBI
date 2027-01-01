import type { OrganizationDto } from '@ninbi/contracts'
import { readShared, SHARED_KEYS, writeShared } from '@/lib/shared-storage'

export const LAST_ORGANIZATION_KEY = SHARED_KEYS.lastOrganization

export function rememberOrganization(id: string): void {
  writeShared(LAST_ORGANIZATION_KEY, id)
}

/** A última aberta neste navegador, se a pessoa ainda está nela; senão, a mais antiga (MIG-03). */
export function preferredOrganization(
  organizations: OrganizationDto[],
): OrganizationDto | undefined {
  const last = readShared(LAST_ORGANIZATION_KEY)
  return (
    organizations.find((item) => item.id === last) ??
    organizations.find((item) => !item.blocked) ??
    organizations[0]
  )
}

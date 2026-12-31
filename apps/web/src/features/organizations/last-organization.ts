import type { OrganizationDto } from '@ninbi/contracts'
import { readShared, writeShared } from '@/lib/shared-storage'

export const LAST_ORGANIZATION_KEY = 'ninbi-last-organization'

export function rememberOrganization(id: string): void {
  writeShared(LAST_ORGANIZATION_KEY, id)
}

/** A última aberta neste navegador, se a pessoa ainda está nela; senão, a mais antiga (MIG-03). */
export function preferredOrganization(
  organizations: OrganizationDto[],
): OrganizationDto | undefined {
  const last = readShared(LAST_ORGANIZATION_KEY)
  return organizations.find((item) => item.id === last) ?? organizations[0]
}

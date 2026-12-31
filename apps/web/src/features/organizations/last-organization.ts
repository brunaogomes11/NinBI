import type { OrganizationDto } from '@ninbi/contracts'

export const LAST_ORGANIZATION_KEY = 'ninbi-last-organization'

export function rememberOrganization(id: string): void {
  try {
    localStorage.setItem(LAST_ORGANIZATION_KEY, id)
  } catch {
    // sem armazenamento: a página inicial abre a organização mais antiga
  }
}

/** A última aberta neste navegador, se a pessoa ainda está nela; senão, a mais antiga (MIG-03). */
export function preferredOrganization(
  organizations: OrganizationDto[],
): OrganizationDto | undefined {
  let last: string | null = null
  try {
    last = localStorage.getItem(LAST_ORGANIZATION_KEY)
  } catch {
    // idem
  }
  return organizations.find((item) => item.id === last) ?? organizations[0]
}

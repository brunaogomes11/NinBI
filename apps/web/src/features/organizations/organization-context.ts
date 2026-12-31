import type { OrganizationDto, Role, SessionUserDto } from '@ninbi/contracts'
import { createContext, useCallback, useContext } from 'react'
import { useSession } from '@/features/auth/useSession'

/** A organização da URL aberta; null fora de `/o/<organização>`. */
export const OrganizationContext = createContext<OrganizationDto | null>(null)

export function useOrganization(): OrganizationDto | null {
  return useContext(OrganizationContext)
}

export type Member = SessionUserDto & { role: Role }

/** A pessoa logada com o papel dela na organização aberta. */
export function useMember(): { user: Member | null } {
  const { user } = useSession()
  const organization = useOrganization()
  return {
    user: user && organization ? { ...user, role: organization.role } : null,
  }
}

export function organizationHome(slug: string): string {
  return `/o/${slug}`
}

/** Completa um caminho do app com a organização aberta: `/configuracoes` vira `/o/acme/configuracoes`. */
export function useOrganizationPath(): (path: string) => string {
  const slug = useOrganization()?.slug
  return useCallback(
    (path) =>
      slug ? `${organizationHome(slug)}${path === '/' ? '' : path}` : path,
    [slug],
  )
}

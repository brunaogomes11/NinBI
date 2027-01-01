import {
  type OrganizationDto,
  organizationUrl,
  PLATFORM_SLUG,
  type Role,
  type SessionUserDto,
  slugOfHost,
} from '@ninbi/contracts'
import { createContext, useCallback, useContext } from 'react'
import { useNavigate } from 'react-router'
import { SESSION_QUERY_KEY, useSession } from '@/features/auth/useSession'
import { address } from '@/lib/address'
import { useAppQueryClient } from '@/lib/query-client'
import { shareStorageAcross } from '@/lib/shared-storage'

/** A organização do endereço aberto; null fora de uma. */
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

type Site = Pick<SessionUserDto, 'siteUrl'>

/** A página inicial da organização: `/o/acme` ou, com subdomínios, `https://acme.bi.empresa.com`. */
export function organizationHome(site: Site | null, slug: string): string {
  return site?.siteUrl ? organizationUrl(site.siteUrl, slug) : `/o/${slug}`
}

/** O painel do operador: `/plataforma` ou, com subdomínios, o endereço `admin.`. */
export function platformHome(site: Site | null): string {
  return site?.siteUrl
    ? organizationUrl(site.siteUrl, PLATFORM_SLUG)
    : '/plataforma'
}

export function isPlatformHost(site: Site | null): boolean {
  return openSubdomain(site) === PLATFORM_SLUG
}

/** O slug do subdomínio aberto; nulo no endereço principal e sem subdomínios. */
export function openSubdomain(site: Site | null): string | null {
  return site?.siteUrl
    ? slugOfHost(address.host(), new URL(site.siteUrl).host)
    : null
}

/** Abre um endereço de `organizationHome`, que pode ser em outro subdomínio. */
export function useOpenHome(): (home: string, replace?: boolean) => void {
  const navigate = useNavigate()
  const client = useAppQueryClient()
  return useCallback(
    (home, replace = false) => {
      if (home.startsWith('/')) {
        navigate(home, { replace })
        return
      }
      // O tema escolhido neste endereço segue para o outro. A sessão pode ter acabado de abrir.
      const session = client.getQueryData<SessionUserDto>(SESSION_QUERY_KEY)
      shareStorageAcross(session?.siteUrl)
      if (replace) address.replace(home)
      else address.open(home)
    },
    [client, navigate],
  )
}

/** Completa um caminho do app com a organização aberta; no subdomínio dela, o caminho já basta. */
export function useOrganizationPath(): (path: string) => string {
  const { user } = useSession()
  const slug = useOrganization()?.slug
  const prefix = slug && !user?.siteUrl ? organizationHome(null, slug) : ''
  return useCallback(
    (path) => (prefix ? `${prefix}${path === '/' ? '' : path}` : path),
    [prefix],
  )
}

import { type OrganizationDto, PLATFORM_SLUG } from '@ninbi/contracts'
import { QueryClientProvider } from '@tanstack/react-query'
import { useLayoutEffect, useState } from 'react'
import { Outlet, useLocation, useParams } from 'react-router'
import { toast } from 'sonner'
import { useSession } from '@/features/auth/useSession'
import { PlatformRoute } from '@/features/platform/PlatformRoute'
import { setRequestOrganization } from '@/lib/api'
import { createQueryClient } from '@/lib/query-client'
import { shareStorageAcross } from '@/lib/shared-storage'
import { rememberOrganization } from './last-organization'
import { OrganizationBlockedPage } from './OrganizationBlockedPage'
import { OrganizationNotFoundPage } from './OrganizationNotFoundPage'
import { OrganizationRedirect, RedirectHome } from './OrganizationRedirect'
import {
  OrganizationContext,
  openSubdomain,
  organizationHome,
} from './organization-context'

/**
 * Tudo abaixo age na organização do endereço (TROCA-03, TROCA-04): a de `/o/<organização>` ou, com
 * subdomínios, a do host. Os endereços da outra forma levam à que vale (SUB-03).
 */
export function OrganizationScope() {
  const { user } = useSession()
  const { pathname } = useLocation()
  const { organizationSlug } = useParams()
  const subdomain = openSubdomain(user)
  const slug = organizationSlug ?? subdomain
  if (slug === PLATFORM_SLUG) return <PlatformRoute />
  if (!slug) return <OrganizationRedirect />
  const organization = user?.organizations.find((item) => item.slug === slug)
  if (!organization) return <OrganizationNotFoundPage />
  if (organizationSlug && user?.siteUrl) {
    return (
      <RedirectHome
        home={organizationHome(user, slug)}
        // Sem os segmentos `/o/<slug>`; o slug pode vir escapado na URL.
        path={`/${pathname.split('/').slice(3).join('/')}`}
      />
    )
  }
  if (organization.blocked) {
    return (
      <OrganizationBlockedPage
        organization={organization}
        blocked={organization.blocked}
      />
    )
  }
  // A chave remonta a tela inteira na troca: nenhum estado da organização anterior passa (TROCA-02).
  return <OpenOrganization key={organization.id} organization={organization} />
}

function OpenOrganization({ organization }: { organization: OrganizationDto }) {
  const { id } = organization
  const siteUrl = useSession().user?.siteUrl
  // Cache próprio: uma resposta atrasada da organização anterior cai no cache descartado.
  const [client] = useState(createQueryClient)
  const [ready, setReady] = useState(false)

  // Antes de montar os filhos, para a primeira consulta já sair com a organização certa.
  useLayoutEffect(() => {
    setRequestOrganization(id)
    shareStorageAcross(siteUrl)
    rememberOrganization(id)
    setReady(true)
    return () => {
      setRequestOrganization(null)
      toast.dismiss()
    }
  }, [id, siteUrl])

  if (!ready) return null
  return (
    <OrganizationContext value={organization}>
      <QueryClientProvider client={client}>
        <Outlet />
      </QueryClientProvider>
    </OrganizationContext>
  )
}

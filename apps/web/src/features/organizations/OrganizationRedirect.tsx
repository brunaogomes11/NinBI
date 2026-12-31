import { Navigate, useLocation } from 'react-router'
import { useSession } from '@/features/auth/useSession'
import { preferredOrganization } from './last-organization'
import { NoOrganizationPage } from './NoOrganizationPage'
import { organizationHome } from './organization-context'

/** Endereço sem organização, como os antigos: abre o mesmo na última usada (MIG-03). */
export function OrganizationRedirect() {
  const { user } = useSession()
  const { pathname, search, hash } = useLocation()
  const organization = preferredOrganization(user?.organizations ?? [])
  if (!organization) return <NoOrganizationPage />
  const path = pathname === '/' ? '' : pathname
  return (
    <Navigate
      to={{
        pathname: `${organizationHome(organization.slug)}${path}`,
        search,
        hash,
      }}
      replace
    />
  )
}

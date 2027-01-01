import { useLayoutEffect } from 'react'
import { useLocation } from 'react-router'
import { useSession } from '@/features/auth/useSession'
import { preferredOrganization } from './last-organization'
import { NoOrganizationPage } from './NoOrganizationPage'
import {
  organizationHome,
  platformHome,
  useOpenHome,
} from './organization-context'

/** Leva a `path` na página inicial dada, mantendo a busca e o fragmento do endereço aberto. */
export function RedirectHome({ home, path }: { home: string; path: string }) {
  const open = useOpenHome()
  const { search, hash } = useLocation()
  const target = `${home}${path === '/' ? '' : path}${search}${hash}`
  useLayoutEffect(() => open(target, true), [open, target])
  return null
}

/** Endereço sem organização, como os antigos: abre o mesmo na última usada (MIG-03). */
export function OrganizationRedirect() {
  const { user } = useSession()
  const { pathname } = useLocation()
  const organization = preferredOrganization(user?.organizations ?? [])
  if (!organization) {
    // Quem só opera a plataforma não precisa de organização.
    if (user?.platformAdmin) {
      return <RedirectHome home={platformHome(user)} path="/" />
    }
    return <NoOrganizationPage />
  }
  return (
    <RedirectHome
      home={organizationHome(user, organization.slug)}
      path={pathname}
    />
  )
}

import type { SessionUserDto } from '@ninbi/contracts'
import {
  organizationHome,
  useOpenHome,
} from '@/features/organizations/organization-context'
import { useAppQueryClient } from '@/lib/query-client'
import { SESSION_QUERY_KEY } from './useSession'

/** Abre o app na organização da conta recém-criada, já com a sessão dela. */
export function useEnterAccount() {
  const client = useAppQueryClient()
  const openHome = useOpenHome()
  return (user: SessionUserDto) => {
    client.setQueryData(SESSION_QUERY_KEY, user)
    const [organization] = user.organizations
    openHome(
      organization ? organizationHome(user, organization.slug) : '/',
      true,
    )
  }
}

import { MESSAGES } from '@ninbi/contracts'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { AuthLayout } from '@/features/auth/AuthLayout'
import { useSession } from '@/features/auth/useSession'
import { RedirectHome } from '@/features/organizations/OrganizationRedirect'
import {
  isPlatformHost,
  platformHome,
} from '@/features/organizations/organization-context'
import { PlatformPage } from './PlatformPage'

/** O painel, só para o operador. Para os demais, a página não existe (PLAT-01). */
export function PlatformRoute() {
  const { user } = useSession()
  if (!user?.platformAdmin) {
    return (
      <AuthLayout title={MESSAGES.platformNotFound}>
        <Button asChild variant="outline">
          <Link to={user?.siteUrl ?? '/'}>Ir para a página inicial</Link>
        </Button>
      </AuthLayout>
    )
  }
  if (user.siteUrl && !isPlatformHost(user)) {
    return <RedirectHome home={platformHome(user)} path="/" />
  }
  return <PlatformPage />
}

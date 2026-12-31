import type { OrganizationDto } from '@ninbi/contracts'
import { QueryClientProvider } from '@tanstack/react-query'
import { useLayoutEffect, useState } from 'react'
import { Outlet, useParams } from 'react-router'
import { toast } from 'sonner'
import { useSession } from '@/features/auth/useSession'
import { setRequestOrganization } from '@/lib/api'
import { createQueryClient } from '@/lib/query-client'
import { rememberOrganization } from './last-organization'
import { OrganizationNotFoundPage } from './OrganizationNotFoundPage'
import { OrganizationContext } from './organization-context'

/** `/o/:organizationSlug`: tudo abaixo age na organização da URL (TROCA-03, TROCA-04). */
export function OrganizationScope() {
  const { user } = useSession()
  const { organizationSlug } = useParams()
  const organization = user?.organizations.find(
    (item) => item.slug === organizationSlug,
  )
  if (!organization) return <OrganizationNotFoundPage />
  // A chave remonta a tela inteira na troca: nenhum estado da organização anterior passa (TROCA-02).
  return <OpenOrganization key={organization.id} organization={organization} />
}

function OpenOrganization({ organization }: { organization: OrganizationDto }) {
  const { id } = organization
  // Cache próprio: uma resposta atrasada da organização anterior cai no cache descartado.
  const [client] = useState(createQueryClient)
  const [ready, setReady] = useState(false)

  // Antes de montar os filhos, para a primeira consulta já sair com a organização certa.
  useLayoutEffect(() => {
    setRequestOrganization(id)
    rememberOrganization(id)
    setReady(true)
    return () => {
      setRequestOrganization(null)
      toast.dismiss()
    }
  }, [id])

  if (!ready) return null
  return (
    <OrganizationContext value={organization}>
      <QueryClientProvider client={client}>
        <Outlet />
      </QueryClientProvider>
    </OrganizationContext>
  )
}

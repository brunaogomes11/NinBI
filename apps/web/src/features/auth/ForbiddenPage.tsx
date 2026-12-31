import { MESSAGES } from '@ninbi/contracts'
import { Link } from 'react-router'
import { useOrganizationPath } from '@/features/organizations/organization-context'

export function ForbiddenPage() {
  const pathTo = useOrganizationPath()
  return (
    <div className="flex flex-col items-start gap-3 p-6">
      <h1 className="font-semibold text-lg">{MESSAGES.forbiddenPage}</h1>
      <Link to={pathTo('/')} className="text-accent-text underline">
        Ir para a página inicial
      </Link>
    </div>
  )
}

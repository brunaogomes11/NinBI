import { can, type Permission } from '@ninbi/contracts'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useMember } from '@/features/organizations/organization-context'
import { ForbiddenPage } from './ForbiddenPage'
import { loginPathFor, useRedirectTarget } from './redirect'
import { useSession } from './useSession'

function QueryFailure({ message }: { message: string }) {
  return (
    <p role="alert" className="p-6 text-destructive">
      {message}
    </p>
  )
}

/** Quem já tem sessão não vê o login: segue para `voltar` ou para a página inicial. */
export function RedirectIfAuthenticated() {
  const { user, isLoading, error } = useSession()
  const target = useRedirectTarget()
  if (isLoading) return null
  if (error) return <QueryFailure message={error.message} />
  if (user) {
    return <Navigate to={target} replace />
  }
  return <Outlet />
}

export function RequireAuth() {
  const { user, isLoading, error } = useSession()
  const location = useLocation()
  if (isLoading) return null
  if (error) return <QueryFailure message={error.message} />
  if (!user) {
    return (
      <Navigate
        to={loginPathFor(`${location.pathname}${location.search}`)}
        replace
      />
    )
  }
  return <Outlet />
}

/** Com senha provisória, só a tela de definir a nova senha está aberta. */
export function RequirePasswordChanged() {
  const { user } = useSession()
  if (user?.mustChangePassword) return <Navigate to="/definir-senha" replace />
  return <Outlet />
}

export function RequirePermission({ permission }: { permission: Permission }) {
  const { user } = useMember()
  if (!user || !can(user.role, permission)) return <ForbiddenPage />
  return <Outlet />
}

import {
  MESSAGES,
  type OrganizationBlock,
  type OrganizationDto,
} from '@ninbi/contracts'
import { useMutation } from '@tanstack/react-query'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { AuthLayout } from '@/features/auth/AuthLayout'
import { useLogout } from '@/features/auth/useLogout'
import { useSession } from '@/features/auth/useSession'
import { apiFetch } from '@/lib/api'
import { organizationHome, platformHome } from './organization-context'

/** No lugar da organização suspensa (PLAT-02) ou com exclusão marcada (CONF-02). */
export function OrganizationBlockedPage({
  organization,
  blocked,
}: {
  organization: OrganizationDto
  blocked: OrganizationBlock
}) {
  const { user, refetch } = useSession()
  const logout = useLogout()
  const cancel = useMutation({
    mutationFn: () =>
      apiFetch(`/api/organizations/${organization.id}/deletion`, {
        method: 'DELETE',
      }),
    onSuccess: async () => {
      await refetch()
      toast.success(MESSAGES.organizationDeletionCanceled)
    },
    onError: (error) => toast.error(error.message),
  })
  const others = (user?.organizations ?? []).filter(
    (item) => item.id !== organization.id && !item.blocked,
  )
  const deleting = blocked.reason === 'DELETING'

  return (
    <AuthLayout
      title={
        deleting
          ? MESSAGES.organizationDeleting
          : MESSAGES.organizationSuspended
      }
    >
      <p className="text-center">
        <strong>{organization.name}</strong>
      </p>
      <p className="text-center text-muted-foreground">
        {deleting
          ? MESSAGES.organizationDeletingHint(
              new Date(blocked.deletesAt).toLocaleDateString('pt-BR'),
            )
          : MESSAGES.organizationSuspendedHint}
      </p>
      {deleting && organization.role === 'ADMIN' && (
        <Button
          type="button"
          disabled={cancel.isPending}
          onClick={() => cancel.mutate()}
          className="bg-[image:var(--gradient-brand)] text-primary-foreground"
        >
          Cancelar exclusão
        </Button>
      )}
      {user?.platformAdmin && (
        <Button asChild variant="outline">
          <Link to={platformHome(user)}>Abrir a plataforma</Link>
        </Button>
      )}
      {others.map((item) => (
        <Button key={item.id} asChild variant="outline">
          <Link to={organizationHome(user, item.slug)}>Abrir {item.name}</Link>
        </Button>
      ))}
      <Button
        type="button"
        variant="outline"
        disabled={logout.isPending}
        onClick={() => logout.mutate()}
      >
        Sair
      </Button>
    </AuthLayout>
  )
}

import {
  MESSAGES,
  organizationUrl,
  type PlatformOrganizationDto,
} from '@ninbi/contracts'
import { LogOut, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useLogout } from '@/features/auth/useLogout'
import { useSession } from '@/features/auth/useSession'
import { expiryLabel } from '@/features/invitations/InvitationsSection'
import { BrandMark } from '@/features/shell/BrandMark'
import { usePlatformOrganizations, useSetSuspended } from './api'
import { SuspendDialog } from './SuspendDialog'
import { FirstAdminDialog, NewTenantDialog } from './TenantDialogs'

/** O painel do operador: monta e acompanha as organizações, sem entrar nelas (PLAT-01, PLAT-03). */
export function PlatformPage() {
  const { user } = useSession()
  const logout = useLogout()
  const [creating, setCreating] = useState(false)
  const organizations = usePlatformOrganizations()

  return (
    <div className="ocean-shell min-h-screen bg-background text-foreground">
      <main className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <BrandMark />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-sm">{user?.email}</span>
            {user && user.organizations.length > 0 && (
              <Button asChild variant="outline">
                <Link to={user.siteUrl ?? '/'}>Minhas organizações</Link>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={logout.isPending}
              onClick={() => logout.mutate()}
            >
              <LogOut aria-hidden="true" />
              Sair
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-semibold text-2xl">Plataforma</h1>
            <p className="text-muted-foreground">
              Só contagens: daqui não se abrem dashboards, consultas nem
              conexões dos clientes.
            </p>
          </div>
          <Button
            type="button"
            onClick={() => setCreating(true)}
            className="bg-[image:var(--gradient-brand)] text-primary-foreground"
          >
            <Plus aria-hidden="true" />
            Nova organização
          </Button>
        </div>
        {organizations.isError ? (
          <Card className="items-start gap-3 rounded-card p-6">
            <p role="alert" className="text-destructive">
              {MESSAGES.platformLoadFailed}
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => organizations.refetch()}
            >
              Tentar novamente
            </Button>
          </Card>
        ) : (
          organizations.data && (
            <OrganizationsTable organizations={organizations.data} />
          )
        )}
      </main>
      {creating && <NewTenantDialog onClose={() => setCreating(false)} />}
    </div>
  )
}

function OrganizationsTable({
  organizations,
}: {
  organizations: PlatformOrganizationDto[]
}) {
  if (organizations.length === 0) {
    return <p className="text-muted-foreground">Nenhuma organização ainda</p>
  }
  return (
    <Card className="rounded-card py-2">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Organização</TableHead>
            <TableHead>Criada em</TableHead>
            <TableHead className="text-right">Membros</TableHead>
            <TableHead className="text-right">Conexões</TableHead>
            <TableHead className="text-right">Dashboards</TableHead>
            <TableHead>Situação</TableHead>
            <TableHead>
              <span className="sr-only">Ações</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {organizations.map((organization) => (
            <OrganizationRow
              key={organization.id}
              organization={organization}
            />
          ))}
        </TableBody>
      </Table>
    </Card>
  )
}

function OrganizationRow({
  organization,
}: {
  organization: PlatformOrganizationDto
}) {
  const { user } = useSession()
  const { id, name, slug, firstAdmin, blocked } = organization
  const [dialog, setDialog] = useState<'invite' | 'suspend' | null>(null)
  const setSuspended = useSetSuspended(id)
  const close = () => setDialog(null)

  return (
    <TableRow>
      <TableCell>
        <span className="block font-medium">{name}</span>
        <span className="text-muted-foreground text-sm">
          {user?.siteUrl
            ? new URL(organizationUrl(user.siteUrl, slug)).host
            : `/o/${slug}`}
        </span>
      </TableCell>
      <TableCell>{formatDay(organization.createdAt)}</TableCell>
      <TableCell className="text-right">{organization.members}</TableCell>
      <TableCell className="text-right">{organization.connections}</TableCell>
      <TableCell className="text-right">{organization.dashboards}</TableCell>
      <TableCell>
        <Situation organization={organization} />
      </TableCell>
      <TableCell className="text-right">
        <div className="inline-flex flex-wrap justify-end gap-2">
          {organization.members === 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Reenviar convite de ${name}`}
              onClick={() => setDialog('invite')}
            >
              Reenviar convite
            </Button>
          )}
          {blocked?.reason === 'SUSPENDED' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Reativar ${name}`}
              disabled={setSuspended.isPending}
              onClick={() =>
                setSuspended.mutate(false, {
                  onError: (error) => toast.error(error.message),
                })
              }
            >
              Reativar
            </Button>
          )}
          {!blocked && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Suspender ${name}`}
              onClick={() => setDialog('suspend')}
            >
              Suspender
            </Button>
          )}
        </div>
        {dialog === 'invite' && (
          <FirstAdminDialog
            organization={organization}
            email={firstAdmin?.email ?? ''}
            onClose={close}
          />
        )}
        {dialog === 'suspend' && (
          <SuspendDialog organization={organization} onClose={close} />
        )}
      </TableCell>
    </TableRow>
  )
}

function Situation({
  organization: { blocked, firstAdmin },
}: {
  organization: PlatformOrganizationDto
}) {
  if (blocked?.reason === 'SUSPENDED') {
    return <Badge variant="destructive">Suspensa</Badge>
  }
  if (blocked) {
    return (
      <Badge variant="destructive">
        Exclusão em {formatDay(blocked.deletesAt)}
      </Badge>
    )
  }
  if (firstAdmin) {
    return (
      <>
        <Badge variant="outline">Aguardando Admin</Badge>
        <span className="mt-1 block max-w-56 whitespace-normal break-words text-muted-foreground text-sm">
          {firstAdmin.email}, {expiryLabel(firstAdmin.expiresAt)}
        </span>
      </>
    )
  }
  return <Badge variant="secondary">Ativa</Badge>
}

function formatDay(date: string): string {
  return new Date(date).toLocaleDateString('pt-BR')
}

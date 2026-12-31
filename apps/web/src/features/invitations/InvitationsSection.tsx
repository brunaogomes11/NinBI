import {
  type InvitationDto,
  MESSAGES,
  ROLE_LABELS,
  type SentInvitationDto,
} from '@ninbi/contracts'
import { useMutation, useQueryClient } from '@tanstack/react-query'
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
import { apiFetch } from '@/lib/api'
import { INVITATIONS_QUERY_KEY, toastInvitation, useInvitations } from './api'

const DAY_MS = 24 * 60 * 60 * 1000

/** "Convites pendentes", na aba Membros (MEMB-01). */
export function InvitationsSection() {
  const invitations = useInvitations()
  return (
    <section
      aria-labelledby="invitations-title"
      className="mt-6 flex flex-col gap-3"
    >
      <h2 id="invitations-title" className="font-semibold text-lg">
        Convites pendentes
      </h2>
      {invitations.isError ? (
        <Card className="items-start gap-3 rounded-card p-6">
          <p role="alert" className="text-destructive">
            {MESSAGES.invitationsLoadFailed}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => invitations.refetch()}
          >
            Tentar novamente
          </Button>
        </Card>
      ) : invitations.data?.length === 0 ? (
        <p className="text-muted-foreground">{MESSAGES.invitationsEmpty}</p>
      ) : (
        invitations.data && <InvitationsTable invitations={invitations.data} />
      )}
    </section>
  )
}

function InvitationsTable({ invitations }: { invitations: InvitationDto[] }) {
  return (
    <Card className="rounded-card py-2">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>E-mail</TableHead>
            <TableHead>Papel</TableHead>
            <TableHead>Situação</TableHead>
            <TableHead>
              <span className="sr-only">Ações</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {invitations.map((invitation) => (
            <InvitationRow key={invitation.id} invitation={invitation} />
          ))}
        </TableBody>
      </Table>
    </Card>
  )
}

function InvitationRow({ invitation }: { invitation: InvitationDto }) {
  const queryClient = useQueryClient()
  const path = `/api/invitations/${invitation.id}`
  const options = {
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: INVITATIONS_QUERY_KEY }),
    onError: (error: Error) => {
      toast.error(error.message)
    },
  }
  const resend = useMutation({
    ...options,
    mutationFn: () =>
      apiFetch<SentInvitationDto>(`${path}/resend`, { method: 'POST' }),
    onSuccess: toastInvitation,
  })
  const cancel = useMutation({
    ...options,
    mutationFn: () => apiFetch(path, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success(MESSAGES.invitationCanceled)
    },
  })
  const pending = resend.isPending || cancel.isPending
  return (
    <TableRow>
      <TableCell className="font-medium">{invitation.email}</TableCell>
      <TableCell>{ROLE_LABELS[invitation.role]}</TableCell>
      <TableCell>
        <Badge variant="outline">Pendente</Badge>{' '}
        <span className="text-muted-foreground text-sm">
          {expiryLabel(invitation.expiresAt)}
        </span>
      </TableCell>
      <TableCell className="space-x-2 text-right">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          aria-label={`Reenviar convite para ${invitation.email}`}
          onClick={() => resend.mutate()}
        >
          Reenviar
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={pending}
          aria-label={`Cancelar convite para ${invitation.email}`}
          onClick={() => cancel.mutate()}
        >
          Cancelar
        </Button>
      </TableCell>
    </TableRow>
  )
}

export function expiryLabel(expiresAt: string, now = Date.now()): string {
  const left = new Date(expiresAt).getTime() - now
  if (left <= 0) return 'vencido'
  const days = Math.ceil(left / DAY_MS)
  return days === 1 ? 'vence em até 1 dia' : `vence em ${days} dias`
}

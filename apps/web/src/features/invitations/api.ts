import type { InvitationDto, SentInvitationDto } from '@ninbi/contracts'
import { MESSAGES } from '@ninbi/contracts'
import { type QueryClient, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { MEMBER_USAGE_QUERY_KEY } from '@/features/users/queryKeys'
import { apiFetch } from '@/lib/api'

export const INVITATIONS_QUERY_KEY = ['invitations'] as const

/** O convite ocupa um lugar do limite: a contagem muda junto com a lista. */
export async function refreshInvitations(client: QueryClient): Promise<void> {
  await Promise.all([
    client.invalidateQueries({ queryKey: INVITATIONS_QUERY_KEY }),
    client.invalidateQueries({ queryKey: MEMBER_USAGE_QUERY_KEY }),
  ])
}

export function useInvitations() {
  return useQuery({
    queryKey: INVITATIONS_QUERY_KEY,
    queryFn: () => apiFetch<InvitationDto[]>('/api/invitations'),
  })
}

/** O convite vale mesmo quando o e-mail falha: a pessoa precisa saber para reenviar (CONTA-08). */
export function toastInvitation({ emailSent }: SentInvitationDto): void {
  if (emailSent) toast.success(MESSAGES.invitationSent)
  else toast.error(MESSAGES.invitationEmailFailed)
}

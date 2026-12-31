import type { InvitationDto, SentInvitationDto } from '@ninbi/contracts'
import { MESSAGES } from '@ninbi/contracts'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api'

export const INVITATIONS_QUERY_KEY = ['invitations'] as const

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

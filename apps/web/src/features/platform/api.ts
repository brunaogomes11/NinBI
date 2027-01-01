import {
  type FirstAdminInput,
  MESSAGES,
  type NewTenantInput,
  type PlatformInvitationSentDto,
  type PlatformOrganizationDto,
} from '@ninbi/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api'

const PATH = '/api/platform/organizations'
const QUERY_KEY = ['platform', 'organizations'] as const

export function usePlatformOrganizations() {
  return useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => apiFetch<PlatformOrganizationDto[]>(PATH),
  })
}

function useRefresh() {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: QUERY_KEY })
}

export function useCreateTenant() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (body: NewTenantInput) =>
      apiFetch<PlatformInvitationSentDto>(PATH, { method: 'POST', body }),
    onSuccess: async ({ emailSent }) => {
      await refresh()
      if (emailSent) toast.success(MESSAGES.platformTenantCreated)
      else toast.error(MESSAGES.platformTenantEmailFailed)
    },
  })
}

export function useInviteFirstAdmin(id: string) {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (body: FirstAdminInput) =>
      apiFetch<PlatformInvitationSentDto>(`${PATH}/${id}/first-admin`, {
        method: 'POST',
        body,
      }),
    onSuccess: async ({ emailSent }) => {
      await refresh()
      if (emailSent) toast.success(MESSAGES.platformInvitationSent)
      else toast.error(MESSAGES.platformInvitationFailed)
    },
  })
}

export function useSetSuspended(id: string) {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (suspended: boolean) =>
      apiFetch(`${PATH}/${id}/suspension`, {
        method: suspended ? 'POST' : 'DELETE',
      }),
    onSuccess: async () => {
      await refresh()
    },
  })
}

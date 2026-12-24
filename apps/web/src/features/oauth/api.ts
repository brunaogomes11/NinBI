import type {
  AuthorizedAppDto,
  McpInfoDto,
  OAuthAuthorizeInfoDto,
  OAuthAuthorizeResultDto,
} from '@ninbi/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'

export const MCP_INFO_QUERY_KEY = ['oauth', 'mcp-info'] as const
export const AUTHORIZED_APPS_QUERY_KEY = ['oauth', 'grants'] as const

/** Os parâmetros OAuth da URL, repassados como vieram (a API valida). */
export function authorizeParamsFrom(
  search: URLSearchParams,
): Record<string, string> {
  const params: Record<string, string> = {}
  for (const [key, value] of search) params[key] = value
  return params
}

export function useAuthorizeInfo(params: Record<string, string>) {
  return useQuery({
    queryKey: ['oauth', 'authorize', params],
    queryFn: () =>
      apiFetch<OAuthAuthorizeInfoDto>(
        `/api/oauth/authorize/info?${new URLSearchParams(params).toString()}`,
      ),
    retry: false,
  })
}

export function useAuthorizeDecision() {
  return useMutation({
    mutationFn: (input: Record<string, string>) =>
      apiFetch<OAuthAuthorizeResultDto>('/api/oauth/authorize', {
        method: 'POST',
        body: input,
      }),
  })
}

export function useMcpInfo() {
  return useQuery({
    queryKey: MCP_INFO_QUERY_KEY,
    queryFn: () => apiFetch<McpInfoDto>('/api/oauth/mcp-info'),
  })
}

export function useAuthorizedApps(all: boolean) {
  return useQuery({
    queryKey: [...AUTHORIZED_APPS_QUERY_KEY, all ? 'all' : 'mine'],
    queryFn: () =>
      apiFetch<AuthorizedAppDto[]>(`/api/oauth/grants${all ? '?all=1' : ''}`),
  })
}

export function useRevokeApp() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/oauth/grants/${id}`, { method: 'DELETE' }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: AUTHORIZED_APPS_QUERY_KEY }),
  })
}

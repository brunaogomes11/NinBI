import type { SessionUserDto } from '@ninbi/contracts'
import { useQuery } from '@tanstack/react-query'
import { ApiError, apiFetch } from '@/lib/api'
import { useAppQueryClient } from '@/lib/query-client'

export const SESSION_QUERY_KEY = ['session'] as const

async function fetchSession(): Promise<SessionUserDto | null> {
  try {
    return await apiFetch<SessionUserDto>('/api/auth/me', {
      notifyUnauthorized: false,
    })
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

/** A pessoa logada, com as organizações dela. `user` é null quando não há sessão; `error` quando a consulta falhou. */
export function useSession() {
  const client = useAppQueryClient()
  const query = useQuery(
    {
      queryKey: SESSION_QUERY_KEY,
      queryFn: fetchSession,
      staleTime: Number.POSITIVE_INFINITY,
      retry: false,
    },
    client,
  )
  return {
    user: query.data ?? null,
    isLoading: query.isPending,
    error: query.error,
    refetch: query.refetch,
  }
}

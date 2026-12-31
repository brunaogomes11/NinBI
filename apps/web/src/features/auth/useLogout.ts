import { useMutation } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api'
import { useAppQueryClient } from '@/lib/query-client'
import { SESSION_QUERY_KEY } from './useSession'

/** Encerra a sessão e, por padrão, abre o login. */
export function useLogout(onDone?: () => void) {
  const client = useAppQueryClient()
  const navigate = useNavigate()
  return useMutation({
    mutationFn: () =>
      apiFetch('/api/auth/logout', {
        method: 'POST',
        notifyUnauthorized: false,
      }),
    onSuccess: () => {
      client.setQueryData(SESSION_QUERY_KEY, null)
      if (onDone) onDone()
      else navigate('/entrar', { replace: true })
    },
    onError: (error) => toast.error(error.message),
  })
}

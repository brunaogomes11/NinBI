import { MESSAGES } from '@ninbi/contracts'
import type { UseMutationResult } from '@tanstack/react-query'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { AuthLayout } from './AuthLayout'

/** "Confira seu e-mail": igual com ou sem conta (CONTA-02, CONTA-07). */
export function LinkSentPage<T>({
  message,
  request,
  values,
}: {
  message: string
  request: UseMutationResult<void, Error, T>
  values: T
}) {
  return (
    <AuthLayout title={MESSAGES.linkSentTitle}>
      <p role="status">{message}</p>
      <Button
        type="button"
        variant="outline"
        disabled={request.isPending}
        onClick={() =>
          request.mutate(values, {
            onSuccess: () => toast.success(MESSAGES.linkSentAgain),
            onError: (error) => toast.error(error.message),
          })
        }
      >
        Enviar de novo
      </Button>
      <BackToLogin />
    </AuthLayout>
  )
}

export function BackToLogin() {
  return (
    <Link
      to="/entrar"
      className="w-fit text-accent-text text-sm hover:underline"
    >
      Voltar para o login
    </Link>
  )
}

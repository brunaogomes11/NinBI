import { MESSAGES } from '@ninbi/contracts'
import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { useLocation } from 'react-router'
import { Button } from '@/components/ui/button'
import { ApiError, apiFetch } from '@/lib/api'
import { AuthLayout } from './AuthLayout'

/** O token do link recebido por e-mail. Vem depois do `#`, que o navegador não manda ao servidor. */
export function useLinkToken(): string {
  return useLocation().hash.slice(1)
}

/** Pergunta à API o que o link abre; perguntar não o gasta (CONTA-03). */
export function useEmailLink<T>(path: string, token: string) {
  return useQuery({
    queryKey: ['email-link', path, token],
    queryFn: () =>
      apiFetch<T>(path, {
        method: 'POST',
        body: { token },
        notifyUnauthorized: false,
      }),
    enabled: token !== '',
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    retry: false,
  })
}

export function isLinkInvalid(error: Error | null): boolean {
  return (
    error instanceof ApiError &&
    (error.code === 'LINK_INVALID' || error.fieldErrors?.token !== undefined)
  )
}

/** "Este link não vale mais", com a saída que cabe a cada tela (CONTA-04). */
export function InvalidLinkPage({ children }: { children: ReactNode }) {
  return (
    <AuthLayout title={MESSAGES.linkInvalid}>
      <p className="text-muted-foreground">{MESSAGES.linkInvalidHint}</p>
      {children}
    </AuthLayout>
  )
}

/** A consulta do link falhou por outro motivo, como a API fora do ar. */
export function LinkFailurePage({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  return (
    <AuthLayout title="Não foi possível abrir o link">
      <p role="alert" className="text-destructive">
        {message}
      </p>
      <Button type="button" variant="outline" onClick={onRetry}>
        Tentar novamente
      </Button>
    </AuthLayout>
  )
}

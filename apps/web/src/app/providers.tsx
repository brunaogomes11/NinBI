import { type QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ReactNode, useLayoutEffect } from 'react'
import { Toaster } from '@/components/ui/sonner'
import { SESSION_QUERY_KEY } from '@/features/auth/useSession'
import { onOrganizationNotFound, onUnauthorized } from '@/lib/api'
import { AppQueryClientContext } from '@/lib/query-client'
import { ThemeProvider } from '@/theme/ThemeProvider'

export function AppProviders({
  client,
  children,
}: {
  client: QueryClient
  children: ReactNode
}) {
  // Um 401 fora do login e da consulta da sessão encerra a sessão em cache;
  // `RequireAuth` então leva ao login guardando a página atual.
  useLayoutEffect(
    () => onUnauthorized(() => client.setQueryData(SESSION_QUERY_KEY, null)),
    [client],
  )
  // Quem perdeu a organização aberta descobre ao reler a sessão (TROCA-04).
  useLayoutEffect(
    () =>
      onOrganizationNotFound(() => {
        void client.invalidateQueries({ queryKey: SESSION_QUERY_KEY })
      }),
    [client],
  )

  return (
    <AppQueryClientContext value={client}>
      <QueryClientProvider client={client}>
        <ThemeProvider>
          {children}
          <Toaster />
        </ThemeProvider>
      </QueryClientProvider>
    </AppQueryClientContext>
  )
}

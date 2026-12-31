import { QueryClient } from '@tanstack/react-query'
import { createContext, useContext } from 'react'

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
  })
}

export const AppQueryClientContext = createContext<QueryClient | null>(null)

/** O cache da pessoa (sessão), que sobrevive à troca de organização; o mais próximo é o da organização. */
export function useAppQueryClient(): QueryClient {
  const client = useContext(AppQueryClientContext)
  if (!client) throw new Error('Falta o AppProviders em volta')
  return client
}

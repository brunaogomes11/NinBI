import { QueryClient } from '@tanstack/react-query'
import { vi } from 'vitest'

/**
 * Todo cache que a tela usa daqui em diante, inclusive o da organização, que ela cria sozinha e
 * `renderApp` não devolve.
 */
export function trackQueryClients(): { queries: () => ReturnType<typeof all> } {
  const mount = vi.spyOn(QueryClient.prototype, 'mount')
  return { queries: () => all(new Set(mount.mock.contexts as QueryClient[])) }
}

function all(clients: Set<QueryClient>) {
  return [...clients].flatMap((client) => client.getQueryCache().findAll())
}

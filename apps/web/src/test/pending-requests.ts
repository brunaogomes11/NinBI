import { waitFor } from '@testing-library/react'
import { server } from './server'

/** Pedidos que a tela já fez e que ainda não chegaram aos handlers. */
const pending = new Set<{ url: string }>()

/** Passa a acompanhar cada `fetch`. Chame depois de `server.listen`, que também troca o `fetch`. */
export function trackRequests(): void {
  const send = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    const request = { url: new URL(url, location.href).href }
    pending.add(request)
    try {
      return await send(input, init)
    } finally {
      // Um pedido cancelado pode nunca chegar.
      pending.delete(request)
    }
  }
  server.events.on('request:start', ({ request }) => {
    const delivered = [...pending].find(({ url }) => url === request.url)
    if (delivered) pending.delete(delivered)
  })
}

/** Espera os pedidos chegarem aos handlers, não a resposta: ela pode nunca vir (`delay('infinite')`). */
export async function requestsDelivered(): Promise<void> {
  if (pending.size === 0) return
  await waitFor(() => {
    if (pending.size > 0) {
      const urls = [...pending].map(({ url }) => url).join(', ')
      throw new Error(`Pedido que não chegou aos handlers: ${urls}`)
    }
  })
}

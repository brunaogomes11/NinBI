import { Agent, buildConnector, fetch as undiciFetch } from 'undici'
import { type AddressPolicy, refusalOf } from './address-policy'

/**
 * `fetch` que só alcança endereços permitidos (SEG-01, SEG-02). A conferência
 * fica na abertura do socket, então vale também para cada redirecionamento.
 */
export function createGuardedFetch(policy: AddressPolicy): typeof fetch {
  const connect = buildConnector({ lookup: policy.lookup })
  const dispatcher = new Agent({
    connect: (options, callback) => {
      try {
        policy.assertLiteral(options.hostname)
      } catch (error) {
        callback(error as Error, null)
        return
      }
      connect(options, callback)
    },
  })
  const guarded = async (
    input: Parameters<typeof undiciFetch>[0],
    init?: Parameters<typeof undiciFetch>[1],
  ) => {
    try {
      return await undiciFetch(input, { ...init, dispatcher })
    } catch (error) {
      throw refusalOf(error) ?? error
    }
  }
  // Os tipos do pacote e os do Node são do mesmo padrão, mas não se reconhecem.
  return guarded as unknown as typeof fetch
}

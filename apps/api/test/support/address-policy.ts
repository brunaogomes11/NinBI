import {
  AddressPolicy,
  type ResolveAll,
} from '../../src/network/address-policy'

/** Resolve pelos nomes dados; o que não está neles é público, sem consultar o DNS. */
export function resolverOf(names: Record<string, string[]> = {}): ResolveAll {
  return (host, _options, callback) =>
    callback(
      null,
      (names[host] ?? ['8.8.8.8']).map((address) => ({
        address,
        family: address.includes(':') ? 6 : 4,
      })),
    )
}

/** Libera os servidores que os testes sobem nesta máquina. */
export const LOOPBACK_ALLOWED = new AddressPolicy(
  ['127.0.0.0/8', '::1'],
  resolverOf({ localhost: ['127.0.0.1'] }),
)

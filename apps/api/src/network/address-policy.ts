import { type LookupAddress, type LookupOptions, lookup } from 'node:dns'
import { BlockList, isIP, type LookupFunction } from 'node:net'
import { MESSAGES } from '@ninbi/contracts'
import { isBlockedAddress, mappedIpv4 } from './blocked-address'

/** O destino é interno e o operador não o liberou (SEG-01). */
export class AddressNotAllowedError extends Error {
  constructor() {
    super(MESSAGES.addressNotAllowed)
    this.name = 'AddressNotAllowedError'
  }
}

/** A recusa por trás de um erro: os clientes HTTP a embrulham em `cause`. */
export function refusalOf(error: unknown): AddressNotAllowedError | null {
  let current: unknown = error
  for (let depth = 0; depth < 6 && current; depth++) {
    if (current instanceof AddressNotAllowedError) return current
    current = (current as { cause?: unknown }).cause
  }
  return null
}

export type ResolveAll = (
  host: string,
  options: LookupOptions & { all: true },
  callback: (
    error: NodeJS.ErrnoException | null,
    addresses: LookupAddress[],
  ) => void,
) => void

function normalizeHost(host: string): string {
  return host
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '')
    .toLowerCase()
}

/**
 * Para onde o NinBI pode se conectar a pedido de uma organização: qualquer
 * endereço público e, dos internos, só os de `NINBI_ALLOWED_PRIVATE_HOSTS`
 * (SEG-01). Quem conecta usa `lookup`, que resolve e confere na mesma vez: o
 * endereço conferido é o usado (SEG-02).
 */
export class AddressPolicy {
  private readonly names = new Set<string>()
  private readonly networks = new BlockList()

  constructor(
    allowed: readonly string[] = [],
    private readonly resolveAll: ResolveAll = lookup,
  ) {
    for (const entry of allowed) {
      const [address = '', bits] = entry.split('/')
      const family = isIP(address)
      if (family === 0) this.names.add(normalizeHost(entry))
      else {
        const type = family === 4 ? 'ipv4' : 'ipv6'
        this.networks.addSubnet(
          address,
          Number(bits ?? (family === 4 ? 32 : 128)),
          type,
        )
      }
    }
  }

  /**
   * Recusa o host escrito como IP interno. Tem de ser chamado antes de conectar:
   * o Node não consulta `lookup` quando o host já é um IP.
   */
  assertLiteral(host: string): void {
    const address = normalizeHost(host)
    if (isIP(address) && !this.permits(address)) {
      throw new AddressNotAllowedError()
    }
  }

  /** `lookup` para `net.connect`: devolve só endereços conferidos. */
  readonly lookup: LookupFunction = (host, options, callback) => {
    this.resolveAll(host, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error, '', 0)
      const first = addresses[0]
      if (!first || !this.permitsAll(host, addresses)) {
        return callback(new AddressNotAllowedError(), '', 0)
      }
      if (options.all) callback(null, addresses)
      else callback(null, first.address, first.family)
    })
  }

  /**
   * Um endereço conferido do host, para quem precisa do IP antes de conectar.
   * Prefere IPv4: com um endereço só, não há outro a tentar onde falta IPv6.
   */
  async resolve(host: string): Promise<string> {
    this.assertLiteral(host)
    const name = normalizeHost(host)
    if (isIP(name)) return name
    const addresses = await new Promise<LookupAddress[]>((resolve, reject) => {
      this.lookup(name, { all: true }, (error, found) => {
        if (error) reject(error)
        else resolve(found as LookupAddress[])
      })
    })
    const chosen = addresses.find((a) => a.family === 4) ?? addresses[0]
    if (!chosen) throw new AddressNotAllowedError()
    return chosen.address
  }

  /**
   * Para salvar um endereço sem conectar nele. O nome que não resolve agora
   * passa: cada uso confere de novo.
   */
  async assertUrl(url: string): Promise<void> {
    try {
      await this.resolve(new URL(url).hostname)
    } catch (error) {
      if (error instanceof AddressNotAllowedError) throw error
    }
  }

  private permitsAll(host: string, addresses: LookupAddress[]): boolean {
    return (
      this.names.has(normalizeHost(host)) ||
      addresses.every(({ address }) => this.permits(address))
    )
  }

  private permits(value: string): boolean {
    const address = value.replace(/%.*$/, '')
    if (!isBlockedAddress(address)) return true
    if (isIP(address) === 4) return this.networks.check(address, 'ipv4')
    const ipv4 = mappedIpv4(address)
    return ipv4
      ? this.networks.check(ipv4, 'ipv4')
      : this.networks.check(address, 'ipv6')
  }
}

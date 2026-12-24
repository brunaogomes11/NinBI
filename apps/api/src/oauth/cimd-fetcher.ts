import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { BlockList, isIP } from 'node:net'

export const CIMD_FETCHER = Symbol('CIMD_FETCHER')

/** Busca o Client ID Metadata Document de um cliente (AD-141). */
export interface CimdFetcher {
  fetch(url: string): Promise<unknown>
}

export const CIMD_TIMEOUT_MS = 5_000
export const CIMD_MAX_BYTES = 64 * 1024

const blocked = new BlockList()
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4')
}
for (const [net, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv6')
}

/** Endereço privado, loopback, link-local ou reservado: o NinBI não busca documento nele (SSRF). */
export function isBlockedAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)
  if (mapped?.[1]) return isBlockedAddress(mapped[1])
  const family = isIP(address)
  if (family === 4) return blocked.check(address, 'ipv4')
  if (family === 6) return blocked.check(address, 'ipv6')
  return true
}

export class CimdFetchError extends Error {}

/** Só https, sem redirect, endereço público fixado na resolução, 5 s e 64 KB. */
export class HttpsCimdFetcher implements CimdFetcher {
  async fetch(value: string): Promise<unknown> {
    const url = new URL(value)
    if (url.protocol !== 'https:') throw new CimdFetchError('não é https')
    const host = url.hostname.replace(/^\[|\]$/g, '')
    const addresses = isIP(host)
      ? [{ address: host, family: isIP(host) }]
      : await lookup(host, { all: true, verbatim: true })
    if (
      !addresses.length ||
      addresses.some((a) => isBlockedAddress(a.address))
    ) {
      throw new CimdFetchError('endereço não permitido')
    }
    const pinned = addresses[0] as { address: string; family: number }
    return new Promise((resolve, reject) => {
      const req = request(
        url,
        {
          method: 'GET',
          headers: { accept: 'application/json' },
          timeout: CIMD_TIMEOUT_MS,
          lookup: (_hostname, options, callback) => {
            if ((options as { all?: boolean }).all) {
              ;(
                callback as (
                  e: null,
                  a: { address: string; family: number }[],
                ) => void
              )(null, [pinned])
            } else {
              callback(null, pinned.address, pinned.family)
            }
          },
        },
        (res) => {
          if (res.statusCode !== 200) {
            res.resume()
            reject(new CimdFetchError(`status ${res.statusCode}`))
            return
          }
          let size = 0
          const chunks: Buffer[] = []
          res.on('data', (chunk: Buffer) => {
            size += chunk.length
            if (size > CIMD_MAX_BYTES) {
              req.destroy(new CimdFetchError('documento grande demais'))
              return
            }
            chunks.push(chunk)
          })
          res.on('end', () => {
            try {
              resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
            } catch {
              reject(new CimdFetchError('documento não é JSON'))
            }
          })
          res.on('error', reject)
        },
      )
      req.on('timeout', () => req.destroy(new CimdFetchError('prazo esgotado')))
      req.on('error', reject)
      req.end()
    })
  }
}

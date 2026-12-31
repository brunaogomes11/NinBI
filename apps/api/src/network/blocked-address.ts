import { BlockList, isIP } from 'node:net'

const blocked = new BlockList()
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4')
}
for (const [net, prefix] of [
  // `::/96` cobre `::`, `::1` e o IPv4 embutido antigo; os prefixos de tradução
  // (`64:ff9b::`, `2002::`, `2001::`...) carregam um IPv4 que pode ser interno.
  ['::', 96],
  ['::ffff:0:0:0', 96],
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['100::', 64],
  ['2001::', 32],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv6')
}

const MAPPED_IPV4 = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/

/** O IPv4 de um endereço `::ffff:...`, em qualquer grafia; nulo quando não é um. */
export function mappedIpv4(address: string): string | null {
  // O `URL` reduz as grafias do IPv6 a uma só (`::ffff:127.0.0.1` vira `::ffff:7f00:1`).
  const canonical = new URL(`http://[${address}]`).hostname.slice(1, -1)
  const match = MAPPED_IPV4.exec(canonical)
  if (!match) return null
  const [high, low] = [
    Number.parseInt(match[1] ?? '', 16),
    Number.parseInt(match[2] ?? '', 16),
  ]
  return [high >> 8, high & 255, low >> 8, low & 255].join('.')
}

/** Endereço privado, de loopback, link-local ou reservado; o que não é IP também é recusado. */
export function isBlockedAddress(value: string): boolean {
  // A zona (`fe80::1%eth0`) não muda a rede do endereço.
  const address = value.replace(/%.*$/, '')
  const family = isIP(address)
  if (family === 4) return blocked.check(address, 'ipv4')
  if (family === 6) {
    const ipv4 = mappedIpv4(address)
    return ipv4 ? isBlockedAddress(ipv4) : blocked.check(address, 'ipv6')
  }
  return true
}

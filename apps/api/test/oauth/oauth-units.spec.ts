import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { isBlockedAddress } from '../../src/network/blocked-address'
import { HttpsCimdFetcher } from '../../src/oauth/cimd-fetcher'
import { sameResource } from '../../src/oauth/oauth-config'
import { pkceMatches } from '../../src/oauth/oauth-crypto'
import {
  isAllowedRedirectUri,
  redirectUriMatches,
} from '../../src/oauth/redirect-uri'

describe('PKCE S256', () => {
  const verifier = 'a'.repeat(43)
  const challenge = createHash('sha256').update(verifier).digest('base64url')

  it('MCPS-05 aceita o verifier certo e recusa outro, curto ou com caractere fora do RFC 7636', () => {
    expect(pkceMatches(verifier, challenge)).toBe(true)
    expect(pkceMatches('b'.repeat(43), challenge)).toBe(false)
    expect(pkceMatches('a'.repeat(42), challenge)).toBe(false)
    expect(pkceMatches(`${'a'.repeat(42)}!`, challenge)).toBe(false)
  })
})

describe('endereços de retorno', () => {
  it('aceita https, http em loopback e esquema de app nativo', () => {
    for (const uri of [
      'https://claude.ai/api/mcp/auth_callback',
      'http://localhost:4000/cb',
      'http://127.0.0.1/cb',
      'http://[::1]:9000/cb',
      'cursor://anysphere.cursor-retrieval/oauth/callback',
      'com.exemplo.app:/oauth',
    ]) {
      expect(isAllowedRedirectUri(uri), uri).toBe(true)
    }
  })

  it('MCPS-05 recusa http fora de loopback, fragmento, credencial e esquemas perigosos', () => {
    for (const uri of [
      'http://exemplo.com/cb',
      'https://exemplo.com/cb#x',
      'https://user:senha@exemplo.com/cb',
      'javascript:alert(1)',
      'data:text/html,oi',
      'file:///etc/passwd',
      'nao-e-url',
    ]) {
      expect(isAllowedRedirectUri(uri), uri).toBe(false)
    }
  })

  it('compara exatamente, exceto a porta em loopback http', () => {
    expect(redirectUriMatches('https://a.com/cb', 'https://a.com/cb')).toBe(
      true,
    )
    expect(redirectUriMatches('https://a.com/cb', 'https://a.com/cb2')).toBe(
      false,
    )
    expect(
      redirectUriMatches('https://a.com:443/cb', 'https://a.com:8443/cb'),
    ).toBe(false)
    expect(
      redirectUriMatches('http://127.0.0.1:1/cb', 'http://127.0.0.1:2/cb'),
    ).toBe(true)
    expect(
      redirectUriMatches('http://127.0.0.1:1/cb', 'http://127.0.0.1:2/outro'),
    ).toBe(false)
    expect(
      redirectUriMatches('http://localhost/cb', 'http://127.0.0.1/cb'),
    ).toBe(false)
  })
})

describe('recurso', () => {
  it('ignora uma barra final e o fragmento', () => {
    expect(sameResource('https://a.com/mcp', 'https://a.com/mcp/')).toBe(true)
    expect(sameResource('https://a.com/mcp#x', 'https://a.com/mcp')).toBe(true)
    expect(sameResource('https://a.com/mcp', 'https://b.com/mcp')).toBe(false)
  })
})

describe('busca do Client ID Metadata Document', () => {
  it('bloqueia endereços privados, loopback, link-local e mapeados', () => {
    for (const address of [
      '127.0.0.1',
      '10.1.2.3',
      '172.20.0.1',
      '192.168.0.10',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      'não-é-ip',
    ]) {
      expect(isBlockedAddress(address), address).toBe(true)
    }
    expect(isBlockedAddress('8.8.8.8')).toBe(false)
    expect(isBlockedAddress('2606:4700:4700::1111')).toBe(false)
  })

  it('recusa http e IP privado sem abrir conexão', async () => {
    const fetcher = new HttpsCimdFetcher()
    await expect(
      fetcher.fetch('http://exemplo.com/cliente.json'),
    ).rejects.toThrow('não é https')
    await expect(
      fetcher.fetch('https://127.0.0.1/cliente.json'),
    ).rejects.toThrow('endereço não permitido')
    await expect(fetcher.fetch('https://[::1]/cliente.json')).rejects.toThrow(
      'endereço não permitido',
    )
  })
})

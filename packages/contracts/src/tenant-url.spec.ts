import { describe, expect, it } from 'vitest'
import { organizationUrl, slugOfHost } from './tenant-url'

describe('endereço da organização', () => {
  it('SUB-01 monta o subdomínio, com a porta quando há', () => {
    expect(organizationUrl('https://bi.x.com', 'acme')).toBe(
      'https://acme.bi.x.com',
    )
    expect(organizationUrl('http://bi.teste:8090', 'acme')).toBe(
      'http://acme.bi.teste:8090',
    )
  })

  it.each([
    ['acme.bi.x.com', 'acme'],
    ['ACME.bi.x.com', 'acme'],
    ['bi.x.com', null],
    ['x.com', null],
    ['a.b.bi.x.com', null],
    ['.bi.x.com', null],
    ['acmebi.x.com', null],
    ['acme.bi.x.com.mal.com', null],
  ])('SUB-01 o host %s é da organização %s', (host, slug) => {
    expect(slugOfHost(host, 'bi.x.com')).toBe(slug)
  })
})

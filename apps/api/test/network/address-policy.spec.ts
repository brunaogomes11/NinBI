import { describe, expect, it } from 'vitest'
import { loadAllowedPrivateHosts } from '../../src/config/env'
import {
  AddressNotAllowedError,
  AddressPolicy,
} from '../../src/network/address-policy'
import { isBlockedAddress } from '../../src/network/blocked-address'
import { resolverOf } from '../support/address-policy'

const names = resolverOf({
  'banco-interno': ['10.0.1.5'],
  misto: ['8.8.8.8', '10.0.1.5'],
  publico: ['2606:4700:4700::1111', '1.1.1.1'],
})

describe('endereços permitidos', () => {
  it('SEG-01 recusa o endereço interno em qualquer grafia', () => {
    for (const address of [
      '127.0.0.1',
      '10.0.1.5',
      '172.18.0.2',
      '192.168.1.1',
      '169.254.169.254',
      '::1',
      '::ffff:10.0.1.5',
      '::ffff:a00:105',
      '0:0:0:0:0:ffff:7f00:1',
      '::127.0.0.1',
      '64:ff9b::7f00:1',
      '2002:7f00:1::',
      '::ffff:0:127.0.0.1',
      '2001:0:7f00:1::',
      '100::1',
      'fd00::1',
      'fe80::1%eth0',
    ]) {
      expect(isBlockedAddress(address), address).toBe(true)
    }
    for (const address of ['8.8.8.8', '2606:4700:4700::1111', '::ffff:8.8.8.8'])
      expect(isBlockedAddress(address), address).toBe(false)
  })

  it('SEG-01 nome que resolve para dentro é recusado, mesmo com um endereço público junto', async () => {
    const policy = new AddressPolicy([], names)
    for (const host of ['banco-interno', 'misto', '10.0.1.5', '[::1]']) {
      await expect(policy.resolve(host), host).rejects.toBeInstanceOf(
        AddressNotAllowedError,
      )
    }
    expect(await policy.resolve('publico')).toBe('1.1.1.1')
  })

  it('SEG-01 libera só o nome ou a rede da lista', async () => {
    const byName = new AddressPolicy(['Banco-Interno'], names)
    expect(await byName.resolve('banco-interno')).toBe('10.0.1.5')
    expect(await byName.resolve('BANCO-INTERNO.')).toBe('10.0.1.5')
    await expect(byName.resolve('10.0.1.5')).rejects.toThrow(
      'Este endereço não é permitido',
    )
    const byNetwork = new AddressPolicy(['10.0.1.0/24'], names)
    expect(await byNetwork.resolve('banco-interno')).toBe('10.0.1.5')
    expect(await byNetwork.resolve('::ffff:10.0.1.5')).toBe('::ffff:10.0.1.5')
    await expect(byNetwork.resolve('10.0.2.5')).rejects.toThrow()
  })

  it('SEG-01 a variável aceita nomes, endereços e redes e recusa o resto', () => {
    const load = (value?: string) =>
      loadAllowedPrivateHosts({ NINBI_ALLOWED_PRIVATE_HOSTS: value })
    expect(load()).toEqual([])
    expect(load(' x8k_banco , 10.0.0.0/8, ::1 ')).toEqual([
      'x8k_banco',
      '10.0.0.0/8',
      '::1',
    ])
    for (const value of [
      'banco:5432',
      'http://banco',
      '*',
      '*.interno',
      '10.0.0.0/40',
      '10.0.0',
      'a b',
    ]) {
      expect(() => load(value), value).toThrow('NINBI_ALLOWED_PRIVATE_HOSTS')
    }
  })
})

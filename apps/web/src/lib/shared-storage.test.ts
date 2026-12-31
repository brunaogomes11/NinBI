import { afterEach, describe, expect, it, vi } from 'vitest'
import { readShared, shareStorageAcross, writeShared } from './shared-storage'

afterEach(() => {
  vi.restoreAllMocks()
  shareStorageAcross(undefined)
})

describe('preferências entre subdomínios', () => {
  it('SUB-02 com subdomínios, grava um cookie do endereço principal', () => {
    const cookie = vi.spyOn(document, 'cookie', 'set')
    writeShared('ninbi-theme', 'light')
    expect(cookie).not.toHaveBeenCalled()
    shareStorageAcross('https://bi.teste')
    writeShared('ninbi-theme', 'dark')
    expect(cookie).toHaveBeenCalledWith(
      expect.stringMatching(/^ninbi-theme=dark; Domain=bi\.teste; Path=\/;/),
    )
  })

  it('SUB-02 o cookie vale mais que o deste subdomínio', () => {
    localStorage.setItem('ninbi-theme', 'light')
    expect(readShared('ninbi-theme')).toBe('light')
    vi.spyOn(document, 'cookie', 'get').mockReturnValue(
      'outro=1; ninbi-theme=dark',
    )
    expect(readShared('ninbi-theme')).toBe('dark')
  })
})

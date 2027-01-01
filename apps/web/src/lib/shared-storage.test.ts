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

  it('SUB-02 ao ligar, o tema já escolhido passa para o cookie, sem trocar o que houver nele', () => {
    localStorage.setItem('ninbi-theme', 'light')
    const cookie = vi.spyOn(document, 'cookie', 'set')
    shareStorageAcross('https://bi.teste')
    expect(cookie).toHaveBeenCalledTimes(1)
    expect(cookie).toHaveBeenCalledWith(
      expect.stringMatching(/^ninbi-theme=light; Domain=bi\.teste;/),
    )
    cookie.mockClear()
    vi.spyOn(document, 'cookie', 'get').mockReturnValue('ninbi-theme=dark')
    shareStorageAcross('https://bi.teste')
    expect(cookie).not.toHaveBeenCalled()
  })

  it('SUB-05 ao desligar, a escolha nova apaga o cookie que sobrou', () => {
    vi.spyOn(document, 'cookie', 'get').mockReturnValue('ninbi-theme=dark')
    const cookie = vi.spyOn(document, 'cookie', 'set')
    writeShared('ninbi-theme', 'light')
    expect(cookie).toHaveBeenCalledWith(
      expect.stringMatching(
        /^ninbi-theme=; Domain=localhost; Path=\/; Max-Age=0/,
      ),
    )
    expect(localStorage.getItem('ninbi-theme')).toBe('light')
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

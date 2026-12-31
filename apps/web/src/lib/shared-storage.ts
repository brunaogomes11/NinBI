import { address } from './address'

const YEAR_SECONDS = 365 * 24 * 60 * 60

let sharedHostname: string | null = null

/**
 * Com subdomínios, o `localStorage` é de cada organização. O que vale para todas, como o tema,
 * vai também em um cookie do endereço principal.
 */
export function shareStorageAcross(siteUrl: string | undefined): void {
  sharedHostname = siteUrl ? new URL(siteUrl).hostname : null
}

export function readShared(key: string): string | null {
  try {
    const cookie = document.cookie
      .split('; ')
      .find((item) => item.startsWith(`${key}=`))
    return cookie ? cookie.slice(key.length + 1) : localStorage.getItem(key)
  } catch {
    return null
  }
}

/** `value` vai sem escape: só valores simples, como um id. */
export function writeShared(key: string, value: string): void {
  try {
    if (sharedHostname) {
      const secure = address.origin().startsWith('https:') ? '; Secure' : ''
      // biome-ignore lint/suspicious/noDocumentCookie: a Cookie Store API não existe em http nem em todo navegador
      document.cookie = `${key}=${value}; Domain=${sharedHostname}; Path=/; Max-Age=${YEAR_SECONDS}; SameSite=Lax${secure}`
    }
    localStorage.setItem(key, value)
  } catch {
    // sem armazenamento, a escolha vale só nesta página
  }
}

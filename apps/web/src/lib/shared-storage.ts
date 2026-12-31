import { address } from './address'

const YEAR_SECONDS = 365 * 24 * 60 * 60

/** O que vale para todas as organizações. O script do `index.html` lê o tema pelo mesmo nome. */
export const SHARED_KEYS = {
  theme: 'ninbi-theme',
  lastOrganization: 'ninbi-last-organization',
} as const

type SharedKey = (typeof SHARED_KEYS)[keyof typeof SHARED_KEYS]

let sharedHostname: string | null = null

/**
 * Com subdomínios, o `localStorage` é de cada organização. O que vale para todas, como o tema,
 * vai também em um cookie do endereço principal; o que já estava só aqui passa para ele.
 */
export function shareStorageAcross(siteUrl: string | undefined): void {
  sharedHostname = siteUrl ? new URL(siteUrl).hostname : null
  if (!sharedHostname) return
  for (const key of Object.values(SHARED_KEYS)) {
    const value = readCookie(key) === null ? readShared(key) : null
    if (value) writeShared(key, value)
  }
}

export function readShared(key: SharedKey): string | null {
  try {
    return readCookie(key) ?? localStorage.getItem(key)
  } catch {
    return null
  }
}

/** `value` vai sem escape: só valores simples, como um id. */
export function writeShared(key: SharedKey, value: string): void {
  try {
    if (sharedHostname) {
      writeCookie(key, value, sharedHostname, YEAR_SECONDS)
    } else if (readCookie(key) !== null) {
      // Subdomínios desligados: o cookie que sobrou valeria mais que esta escolha.
      writeCookie(key, '', new URL(address.origin()).hostname, 0)
    }
    localStorage.setItem(key, value)
  } catch {
    // sem armazenamento, a escolha vale só nesta página
  }
}

function readCookie(key: SharedKey): string | null {
  const cookie = document.cookie
    .split('; ')
    .find((item) => item.startsWith(`${key}=`))
  return cookie ? cookie.slice(key.length + 1) : null
}

function writeCookie(
  key: SharedKey,
  value: string,
  domain: string,
  maxAge: number,
): void {
  const secure = address.origin().startsWith('https:') ? '; Secure' : ''
  // biome-ignore lint/suspicious/noDocumentCookie: a Cookie Store API não existe em http nem em todo navegador
  document.cookie = `${key}=${value}; Domain=${domain}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`
}

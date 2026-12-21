const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
/** Esquema privado de app nativo em domínio reverso (RFC 8252 §7.1), ex.: `com.exemplo.app:/cb`. */
const PRIVATE_SCHEME = /^[a-z][a-z0-9+-]*(\.[a-z0-9+-]+)+:$/
/** Esquemas de apps conhecidos que não seguem o domínio reverso. */
const KNOWN_APP_SCHEMES = new Set([
  'cursor:',
  'vscode:',
  'vscode-insiders:',
  'windsurf:',
])

/** Endereço de retorno aceito no registro: https, http em loopback, ou esquema de app nativo. Nunca com fragmento. */
export function isAllowedRedirectUri(value: string): boolean {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.hash || value.includes('#')) return false
  if (url.username || url.password) return false
  if (url.protocol === 'https:') return url.hostname !== ''
  if (url.protocol === 'http:') return LOOPBACK_HOSTS.has(url.hostname)
  return (
    PRIVATE_SCHEME.test(url.protocol) || KNOWN_APP_SCHEMES.has(url.protocol)
  )
}

/** Igualdade exata, exceto a porta em loopback http (RFC 8252 §7.3). */
export function redirectUriMatches(
  registered: string,
  requested: string,
): boolean {
  if (registered === requested) return true
  try {
    const a = new URL(registered)
    const b = new URL(requested)
    return (
      a.protocol === 'http:' &&
      b.protocol === 'http:' &&
      LOOPBACK_HOSTS.has(a.hostname) &&
      a.hostname === b.hostname &&
      a.pathname === b.pathname &&
      a.search === b.search
    )
  } catch {
    return false
  }
}

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

/** Token opaco de 32 bytes (códigos, access e refresh). */
export function randomToken(): string {
  return randomBytes(32).toString('base64url')
}

/** Só o hash vai ao banco, como em `sessions`. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

const VERIFIER_PATTERN = /^[A-Za-z0-9\-._~]{43,128}$/

/** PKCE S256 (RFC 7636): `BASE64URL(SHA256(verifier)) == challenge`. */
export function pkceMatches(verifier: string, challenge: string): boolean {
  if (!VERIFIER_PATTERN.test(verifier)) return false
  const computed = Buffer.from(
    createHash('sha256').update(verifier).digest('base64url'),
  )
  const expected = Buffer.from(challenge)
  return (
    computed.length === expected.length && timingSafeEqual(computed, expected)
  )
}

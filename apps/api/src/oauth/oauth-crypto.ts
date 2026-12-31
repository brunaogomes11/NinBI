import { createHash, timingSafeEqual } from 'node:crypto'

export { hashToken, randomToken } from '../common/tokens'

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

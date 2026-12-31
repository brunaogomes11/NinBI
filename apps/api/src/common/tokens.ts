import { createHash, randomBytes } from 'node:crypto'

/** Token opaco de 32 bytes: sessões, links de e-mail e tokens OAuth. */
export function randomToken(): string {
  return randomBytes(32).toString('base64url')
}

/** Só o hash vai ao banco. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

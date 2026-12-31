import type { CookieOptions, Request, Response } from 'express'
import { loadTenantSite } from '../config/env'
import { SESSION_IDLE_LIMIT_MS } from './session.service'

export const SESSION_COOKIE = 'ninbi_session'

/**
 * Com subdomínios, a sessão vale para todos: a pessoa entra uma vez e troca de organização. O
 * nome é outro porque o cookie antigo, só do endereço principal, chegaria junto com o novo.
 */
export const SHARED_SESSION_COOKIE = 'ninbi_shared_session'

function sessionCookie(): { name: string; options: CookieOptions } {
  const site = loadTenantSite()
  return site
    ? {
        name: SHARED_SESSION_COOKIE,
        options: { path: '/', domain: site.hostname },
      }
    : { name: SESSION_COOKIE, options: { path: '/' } }
}

export function readSessionToken(request: Request): string | undefined {
  const token = request.cookies?.[sessionCookie().name]
  return typeof token === 'string' && token.length > 0 ? token : undefined
}

export function setSessionCookie(response: Response, token: string): void {
  const { name, options } = sessionCookie()
  response.cookie(name, token, {
    ...options,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NINBI_COOKIE_SECURE === 'true',
    maxAge: SESSION_IDLE_LIMIT_MS,
  })
}

export function clearSessionCookie(response: Response): void {
  const { name, options } = sessionCookie()
  response.clearCookie(name, options)
}

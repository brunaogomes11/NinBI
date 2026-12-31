import type { CookieOptions, Request, Response } from 'express'
import { loadPublicUrl, loadTenantSite } from '../config/env'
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

/** O cookie do outro modo, que sobra no navegador depois de ligar ou desligar os subdomínios. */
function staleCookie(): { name: string; options: CookieOptions } {
  if (loadTenantSite()) return { name: SESSION_COOKIE, options: { path: '/' } }
  const url = loadPublicUrl()
  return {
    name: SHARED_SESSION_COOKIE,
    options: { path: '/', ...(url && { domain: new URL(url).hostname }) },
  }
}

export function readStaleSessionToken(request: Request): string | undefined {
  return tokenIn(request, staleCookie().name)
}

export function clearStaleSessionCookie(response: Response): void {
  const { name, options } = staleCookie()
  response.clearCookie(name, options)
}

function tokenIn(request: Request, name: string): string | undefined {
  const token = request.cookies?.[name]
  return typeof token === 'string' && token.length > 0 ? token : undefined
}

export function readSessionToken(request: Request): string | undefined {
  return tokenIn(request, sessionCookie().name)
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

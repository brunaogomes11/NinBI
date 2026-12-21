import { loadPublicUrl } from '../config/env'

export const OAUTH_CONFIG = Symbol('OAUTH_CONFIG')

/** Endereço público do NinBI (AD-142). Objeto mutável só para os testes trocarem a porta depois de subir o app. */
export interface OAuthConfig {
  publicUrl: string | null
}

export function oauthConfigFromEnv(): OAuthConfig {
  return { publicUrl: loadPublicUrl() }
}

export interface OAuthUrls {
  issuer: string
  resource: string
  authorize: string
  token: string
  register: string
  revoke: string
  protectedResourceMetadata: string
}

export function oauthUrls(publicUrl: string): OAuthUrls {
  return {
    issuer: publicUrl,
    resource: `${publicUrl}/mcp`,
    authorize: `${publicUrl}/oauth/autorizar`,
    token: `${publicUrl}/api/oauth/token`,
    register: `${publicUrl}/api/oauth/register`,
    revoke: `${publicUrl}/api/oauth/revoke`,
    protectedResourceMetadata: `${publicUrl}/.well-known/oauth-protected-resource/mcp`,
  }
}

/** Compara identificadores de recurso ignorando uma barra final e o fragmento (RFC 8707). */
export function sameResource(a: string, b: string): boolean {
  const normalize = (value: string) =>
    value.replace(/#.*$/, '').replace(/\/$/, '')
  return normalize(a) === normalize(b)
}

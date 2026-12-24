import { buildOAuthProtectedResourceMetadata } from '@modelcontextprotocol/server'
import { Controller, Get, Inject, Res } from '@nestjs/common'
import { MESSAGES, OAUTH_SCOPE } from '@ninbi/contracts'
import type { Response } from 'express'
import { Public } from '../auth/decorators'
import { OAUTH_CONFIG, type OAuthConfig, oauthUrls } from './oauth-config'

/** Rotas fora do prefixo `api` (ver `configureApp`): RFC 9728 e RFC 8414 (MCPS-02). */
export const WELL_KNOWN_PATHS = [
  '.well-known/oauth-protected-resource',
  '.well-known/oauth-protected-resource/mcp',
  '.well-known/oauth-authorization-server',
] as const

@Public()
@Controller('.well-known')
export class OAuthMetadataController {
  constructor(@Inject(OAUTH_CONFIG) private readonly config: OAuthConfig) {}

  @Get('oauth-protected-resource/mcp')
  protectedResource(@Res() res: Response): void {
    this.send(res, () => this.resourceMetadata())
  }

  /** Clientes que procuram o documento na raiz do domínio. */
  @Get('oauth-protected-resource')
  protectedResourceRoot(@Res() res: Response): void {
    this.send(res, () => this.resourceMetadata())
  }

  @Get('oauth-authorization-server')
  authorizationServer(@Res() res: Response): void {
    this.send(res, () => this.authorizationMetadata())
  }

  private send(res: Response, build: () => unknown): void {
    if (!this.config.publicUrl) {
      res
        .status(404)
        .json({ error: 'not_found', error_description: MESSAGES.mcpDisabled })
      return
    }
    res.set('Cache-Control', 'public, max-age=300').json(build())
  }

  private resourceMetadata() {
    const urls = oauthUrls(this.config.publicUrl as string)
    return {
      ...buildOAuthProtectedResourceMetadata({
        oauthMetadata: this.authorizationMetadata(),
        resourceServerUrl: new URL(urls.resource),
        scopesSupported: [OAUTH_SCOPE],
        resourceName: 'NinBI',
      }),
      bearer_methods_supported: ['header'],
    }
  }

  private authorizationMetadata() {
    const urls = oauthUrls(this.config.publicUrl as string)
    return {
      issuer: urls.issuer,
      authorization_endpoint: urls.authorize,
      token_endpoint: urls.token,
      registration_endpoint: urls.register,
      revocation_endpoint: urls.revoke,
      scopes_supported: [OAUTH_SCOPE],
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none'],
      revocation_endpoint_auth_methods_supported: ['none'],
      code_challenge_methods_supported: ['S256'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    }
  }
}

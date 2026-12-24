import {
  type AuthInfo,
  OAuthError,
  OAuthErrorCode,
  type OAuthTokenVerifier,
} from '@modelcontextprotocol/server'
import { Inject, Injectable } from '@nestjs/common'
import { OAUTH_SCOPE } from '@ninbi/contracts'
import type { SessionUser } from '../auth/session.service'
import { OAuthTokensService } from './oauth-tokens.service'

export interface McpAuthExtra extends Record<string, unknown> {
  user: SessionUser
  grantId: string
}

/** `OAuthTokenVerifier` do SDK sobre os tokens opacos do NinBI (MCPS-06, MCPS-07). */
@Injectable()
export class NinbiTokenVerifier implements OAuthTokenVerifier {
  constructor(
    @Inject(OAuthTokensService) private readonly tokens: OAuthTokensService,
  ) {}

  async verifyAccessToken(token: string): Promise<AuthInfo> {
    const access = await this.tokens.verifyAccess(token)
    if (!access) {
      throw new OAuthError(
        OAuthErrorCode.InvalidToken,
        // Vai no cabeçalho WWW-Authenticate, que só aceita ASCII: sem acento.
        'Token invalido, vencido ou revogado',
      )
    }
    const extra: McpAuthExtra = { user: access.user, grantId: access.grantId }
    return {
      token,
      clientId: access.clientId,
      scopes: [OAUTH_SCOPE],
      expiresAt: Math.floor(access.expiresAt.getTime() / 1000),
      resource: new URL(access.resource),
      extra,
    }
  }
}

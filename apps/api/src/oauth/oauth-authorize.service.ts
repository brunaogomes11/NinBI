import { Inject, Injectable, Logger } from '@nestjs/common'
import {
  MESSAGES,
  type OAuthAuthorizeDecision,
  type OAuthAuthorizeInfoDto,
  type OAuthAuthorizeParams,
} from '@ninbi/contracts'
import { and, eq, isNull } from 'drizzle-orm'
import type { Account } from '../auth/session.service'
import { AppError } from '../common/app-error'
import { Clock } from '../common/clock'
import { type AppDatabase, SYSTEM_DB } from '../database/database.module'
import { oauthCodes, oauthGrants, sessions, users } from '../database/schema'
import { OrganizationsService } from '../organizations/organizations.service'
import { type OAuthClient, OAuthClientsService } from './oauth-clients.service'
import {
  OAUTH_CONFIG,
  type OAuthConfig,
  oauthUrls,
  sameResource,
} from './oauth-config'
import { hashToken, randomToken } from './oauth-crypto'
import { redirectUriMatches } from './redirect-uri'

export const AUTHORIZATION_CODE_TTL_MS = 60_000

/** Erro mostrado na página de consentimento, sem redirecionar (redirect não validado nunca recebe nada). */
function pageError(message: string): AppError {
  return new AppError(400, 'VALIDATION_ERROR', message)
}

/** Página de consentimento: valida o pedido, cria o grant e o código de uso único (MCPS-03, MCPS-04, MCPS-05). */
@Injectable()
export class OAuthAuthorizeService {
  private readonly logger = new Logger('OAuth')

  constructor(
    @Inject(SYSTEM_DB) private readonly db: AppDatabase,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(OAUTH_CONFIG) private readonly config: OAuthConfig,
    @Inject(OAuthClientsService) private readonly clients: OAuthClientsService,
    @Inject(OrganizationsService)
    private readonly organizations: OrganizationsService,
  ) {}

  async info(
    user: Account,
    params: OAuthAuthorizeParams,
  ): Promise<OAuthAuthorizeInfoDto> {
    const { client } = await this.validate(params)
    return {
      clientId: client.id,
      clientName: client.name,
      redirectOrigin: redirectOrigin(params.redirect_uri),
      userName: user.name,
    }
  }

  async decide(
    user: Account,
    sessionToken: string,
    input: OAuthAuthorizeDecision,
  ): Promise<{ redirectUrl: string }> {
    const { client, resource, issuer } = await this.validate(input)
    const target = new URL(input.redirect_uri)
    if (input.decision === 'deny') {
      target.searchParams.set('error', 'access_denied')
      if (input.state !== undefined)
        target.searchParams.set('state', input.state)
      target.searchParams.set('iss', issuer)
      this.logger.log(`oauth denied user=${user.id} client=${client.id}`)
      return { redirectUrl: target.toString() }
    }

    // O aplicativo alcança só a organização escolhida aqui (TROCA-07).
    const { organizationId } = await this.organizations.memberIn(
      user,
      input.organizationId,
    )
    const now = this.clock.now()
    const code = randomToken()
    const grantId = await this.db.transaction(async (tx) => {
      await assertSessionStillOpen(tx, user.id, sessionToken)
      const grantId = await grantFor(tx, {
        organizationId,
        userId: user.id,
        clientId: client.id,
        createdAt: now,
      })
      await tx.insert(oauthCodes).values({
        codeHash: hashToken(code),
        grantId,
        redirectUri: input.redirect_uri,
        codeChallenge: input.code_challenge,
        resource,
        expiresAt: new Date(now.getTime() + AUTHORIZATION_CODE_TTL_MS),
      })
      return grantId
    })
    target.searchParams.set('code', code)
    if (input.state !== undefined) target.searchParams.set('state', input.state)
    target.searchParams.set('iss', issuer)
    this.logger.log(
      `oauth authorized user=${user.id} client=${client.id} grant=${grantId}`,
    )
    return { redirectUrl: target.toString() }
  }

  private async validate(params: OAuthAuthorizeParams): Promise<{
    client: OAuthClient
    resource: string
    issuer: string
  }> {
    if (!this.config.publicUrl) {
      throw new AppError(404, 'NOT_FOUND', MESSAGES.mcpDisabled)
    }
    const urls = oauthUrls(this.config.publicUrl)
    const client = await this.clients.resolve(params.client_id)
    if (!client) throw pageError(MESSAGES.oauthUnknownClient)
    if (
      !client.redirectUris.some((uri) =>
        redirectUriMatches(uri, params.redirect_uri),
      )
    ) {
      throw pageError(MESSAGES.oauthRedirectMismatch)
    }
    if (
      params.resource !== undefined &&
      !sameResource(params.resource, urls.resource)
    ) {
      throw pageError(MESSAGES.oauthResourceMismatch)
    }
    return { client, resource: urls.resource, issuer: urls.issuer }
  }
}

function redirectOrigin(value: string): string {
  const url = new URL(value)
  return url.protocol === 'http:' || url.protocol === 'https:'
    ? url.origin
    : `${url.protocol}//${url.host}`
}

type Transaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0]

/**
 * Trocar a senha encerra as sessões e revoga os aplicativos. A trava na conta faz a troca esperar:
 * a autorização entra antes dela, e é revogada, ou encontra a sessão já encerrada.
 */
async function assertSessionStillOpen(
  tx: Transaction,
  userId: string,
  sessionToken: string,
): Promise<void> {
  await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .for('share')
  const [session] = await tx
    .select({ id: sessions.id })
    .from(sessions)
    .where(eq(sessions.tokenHash, hashToken(sessionToken)))
  if (!session) {
    throw new AppError(401, 'UNAUTHENTICATED', MESSAGES.unauthenticated)
  }
}

/** A autorização em vigor da pessoa para o aplicativo nesta organização, ou uma nova. */
async function grantFor(
  tx: Transaction,
  grant: Pick<
    typeof oauthGrants.$inferInsert,
    'userId' | 'clientId' | 'createdAt'
  > & { organizationId: string },
): Promise<string> {
  const [existing] = await tx
    .select({ id: oauthGrants.id })
    .from(oauthGrants)
    .where(
      and(
        eq(oauthGrants.organizationId, grant.organizationId),
        eq(oauthGrants.userId, grant.userId),
        eq(oauthGrants.clientId, grant.clientId),
        isNull(oauthGrants.revokedAt),
      ),
    )
  if (existing) return existing.id
  const [created] = await tx.insert(oauthGrants).values(grant).returning()
  if (!created) throw new Error('grant não inserido')
  return created.id
}

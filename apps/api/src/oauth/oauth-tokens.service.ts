import { Inject, Injectable, Logger } from '@nestjs/common'
import type { Role } from '@ninbi/contracts'
import { OAUTH_SCOPE } from '@ninbi/contracts'
import { and, eq, isNull, lte, notExists } from 'drizzle-orm'
import { z } from 'zod'
import type { SessionUser } from '../auth/session.service'
import { Clock } from '../common/clock'
import { type AppDatabase, SYSTEM_DB } from '../database/database.module'
import {
  memberships,
  oauthClients,
  oauthCodes,
  oauthGrants,
  oauthTokens,
  users,
} from '../database/schema'
import { sameResource } from './oauth-config'
import { hashToken, pkceMatches, randomToken } from './oauth-crypto'
import { OAuthEndpointError } from './oauth-error'
import { OAuthGrantsService } from './oauth-grants.service'
import { redirectUriMatches } from './redirect-uri'

export const ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000
const LAST_USED_THROTTLE_MS = 60_000

const codeGrantSchema = z.object({
  grant_type: z.literal('authorization_code'),
  code: z.string().min(1).max(512),
  redirect_uri: z.string().min(1).max(2048),
  client_id: z.string().min(1).max(2048),
  code_verifier: z.string().min(1).max(256),
  resource: z.string().max(2048).optional(),
})

const refreshGrantSchema = z.object({
  grant_type: z.literal('refresh_token'),
  refresh_token: z.string().min(1).max(512),
  client_id: z.string().min(1).max(2048),
  resource: z.string().max(2048).optional(),
  scope: z.string().max(512).optional(),
})

export interface TokenResponse {
  access_token: string
  token_type: 'Bearer'
  expires_in: number
  refresh_token: string
  scope: string
}

export interface VerifiedAccess {
  user: SessionUser
  grantId: string
  clientId: string
  resource: string
  expiresAt: Date
}

/** A participação de quem autorizou, na organização do aplicativo: é ela que vale, não outra. */
const grantMembership = and(
  eq(memberships.organizationId, oauthGrants.organizationId),
  eq(memberships.userId, oauthGrants.userId),
)

const invalidGrant = (description: string) =>
  new OAuthEndpointError(400, 'invalid_grant', description)

/** Emissão, rotação, revogação e verificação de tokens opacos (AD-141). */
/** Intervalo mínimo entre duas limpezas de tokens e códigos vencidos. */
export const PURGE_INTERVAL_MS = 60 * 60 * 1000

/**
 * Cliente sem nenhum grant é apagado depois deste prazo. Uma semana, e não um dia: o cliente
 * guarda o client_id e, se a pessoa só autorizar depois, ainda encontra o registro.
 */
export const UNUSED_CLIENT_TTL_MS = 7 * 24 * 60 * 60 * 1000

@Injectable()
export class OAuthTokensService {
  private lastPurgeAt = Number.NEGATIVE_INFINITY

  private readonly logger = new Logger('OAuth')

  constructor(
    @Inject(SYSTEM_DB) private readonly db: AppDatabase,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(OAuthGrantsService) private readonly grants: OAuthGrantsService,
  ) {}

  async token(body: unknown): Promise<TokenResponse> {
    const grantType = (body as { grant_type?: unknown } | null)?.grant_type
    if (grantType === 'authorization_code') {
      const parsed = codeGrantSchema.safeParse(body)
      if (!parsed.success) throw invalidRequest()
      return this.exchangeCode(parsed.data)
    }
    if (grantType === 'refresh_token') {
      const parsed = refreshGrantSchema.safeParse(body)
      if (!parsed.success) throw invalidRequest()
      return this.refresh(parsed.data)
    }
    throw new OAuthEndpointError(
      400,
      'unsupported_grant_type',
      'grant_type aceitos: authorization_code e refresh_token',
    )
  }

  private async exchangeCode(
    input: z.infer<typeof codeGrantSchema>,
  ): Promise<TokenResponse> {
    const now = this.clock.now()
    const [row] = await this.db
      .select({
        code: oauthCodes,
        clientId: oauthGrants.clientId,
        revokedAt: oauthGrants.revokedAt,
        memberStatus: memberships.status,
      })
      .from(oauthCodes)
      .innerJoin(oauthGrants, eq(oauthGrants.id, oauthCodes.grantId))
      .innerJoin(memberships, grantMembership)
      .where(eq(oauthCodes.codeHash, hashToken(input.code)))
    if (!row) throw invalidGrant('Código inválido')
    const { code } = row
    if (code.usedAt) {
      // Código reusado: alguém pode ter interceptado; corta o acesso inteiro (RFC 6749 §4.1.2).
      await this.grants.revokeGrant(code.grantId)
      this.logger.warn(`oauth reuse kind=code grant=${code.grantId}`)
      throw invalidGrant('Código já usado')
    }
    if (code.expiresAt.getTime() <= now.getTime()) {
      throw invalidGrant('Código vencido')
    }
    if (row.clientId !== input.client_id)
      throw invalidGrant('Cliente divergente')
    if (!redirectUriMatches(code.redirectUri, input.redirect_uri)) {
      throw invalidGrant('redirect_uri divergente')
    }
    if (!pkceMatches(input.code_verifier, code.codeChallenge)) {
      throw invalidGrant('code_verifier não confere')
    }
    if (
      input.resource !== undefined &&
      !sameResource(input.resource, code.resource)
    ) {
      throw new OAuthEndpointError(400, 'invalid_target', 'resource divergente')
    }
    if (row.revokedAt || row.memberStatus !== 'ACTIVE') {
      throw invalidGrant('Acesso revogado')
    }
    const [claimed] = await this.db
      .update(oauthCodes)
      .set({ usedAt: now })
      .where(
        and(eq(oauthCodes.codeHash, code.codeHash), isNull(oauthCodes.usedAt)),
      )
      .returning()
    if (!claimed) {
      await this.grants.revokeGrant(code.grantId)
      throw invalidGrant('Código já usado')
    }
    this.logger.log(`oauth token issued kind=code grant=${code.grantId}`)
    return this.issue(code.grantId, code.resource)
  }

  private async refresh(
    input: z.infer<typeof refreshGrantSchema>,
  ): Promise<TokenResponse> {
    const now = this.clock.now()
    const [row] = await this.db
      .select({
        token: oauthTokens,
        clientId: oauthGrants.clientId,
        revokedAt: oauthGrants.revokedAt,
        memberStatus: memberships.status,
      })
      .from(oauthTokens)
      .innerJoin(oauthGrants, eq(oauthGrants.id, oauthTokens.grantId))
      .innerJoin(memberships, grantMembership)
      .where(eq(oauthTokens.tokenHash, hashToken(input.refresh_token)))
    if (row?.token.kind !== 'REFRESH') {
      throw invalidGrant('refresh_token inválido')
    }
    const { token } = row
    if (row.clientId !== input.client_id)
      throw invalidGrant('Cliente divergente')
    if (token.replacedAt) {
      await this.grants.revokeGrant(token.grantId)
      this.logger.warn(`oauth reuse kind=refresh grant=${token.grantId}`)
      throw invalidGrant('refresh_token já usado')
    }
    if (token.expiresAt.getTime() <= now.getTime()) {
      throw invalidGrant('refresh_token vencido')
    }
    if (row.revokedAt || row.memberStatus !== 'ACTIVE') {
      throw invalidGrant('Acesso revogado')
    }
    if (
      input.resource !== undefined &&
      !sameResource(input.resource, token.resource)
    ) {
      throw new OAuthEndpointError(400, 'invalid_target', 'resource divergente')
    }
    const [claimed] = await this.db
      .update(oauthTokens)
      .set({ replacedAt: now })
      .where(
        and(
          eq(oauthTokens.tokenHash, token.tokenHash),
          isNull(oauthTokens.replacedAt),
        ),
      )
      .returning()
    if (!claimed) {
      await this.grants.revokeGrant(token.grantId)
      throw invalidGrant('refresh_token já usado')
    }
    this.logger.log(`oauth token issued kind=refresh grant=${token.grantId}`)
    return this.issue(token.grantId, token.resource)
  }

  /** RFC 7009: sempre 200. Revogar o refresh revoga o grant; o access só some. */
  async revoke(body: unknown): Promise<void> {
    const value = (body as { token?: unknown } | null)?.token
    if (typeof value !== 'string' || !value) throw invalidRequest()
    const [row] = await this.db
      .select({ kind: oauthTokens.kind, grantId: oauthTokens.grantId })
      .from(oauthTokens)
      .where(eq(oauthTokens.tokenHash, hashToken(value)))
    if (!row) return
    if (row.kind === 'REFRESH') {
      await this.grants.revokeGrant(row.grantId)
    } else {
      await this.db
        .delete(oauthTokens)
        .where(eq(oauthTokens.tokenHash, hashToken(value)))
    }
    this.logger.log(`oauth token revoked kind=${row.kind} grant=${row.grantId}`)
  }

  /** O usuário atual do token de acesso, ou nulo (MCPS-06, MCPS-07). */
  async verifyAccess(value: string): Promise<VerifiedAccess | null> {
    const now = this.clock.now()
    const [row] = await this.db
      .select({
        kind: oauthTokens.kind,
        resource: oauthTokens.resource,
        expiresAt: oauthTokens.expiresAt,
        grantId: oauthGrants.id,
        clientId: oauthGrants.clientId,
        revokedAt: oauthGrants.revokedAt,
        lastUsedAt: oauthGrants.lastUsedAt,
        id: users.id,
        name: users.name,
        email: users.email,
        organizationId: memberships.organizationId,
        role: memberships.role,
        status: memberships.status,
        mustChangePassword: users.mustChangePassword,
      })
      .from(oauthTokens)
      .innerJoin(oauthGrants, eq(oauthGrants.id, oauthTokens.grantId))
      .innerJoin(memberships, grantMembership)
      .innerJoin(users, eq(users.id, oauthGrants.userId))
      .where(eq(oauthTokens.tokenHash, hashToken(value)))
    if (
      row?.kind !== 'ACCESS' ||
      row.revokedAt ||
      row.status !== 'ACTIVE' ||
      row.mustChangePassword ||
      row.expiresAt.getTime() <= now.getTime()
    ) {
      return null
    }
    if (
      !row.lastUsedAt ||
      now.getTime() - row.lastUsedAt.getTime() >= LAST_USED_THROTTLE_MS
    ) {
      await this.db
        .update(oauthGrants)
        .set({ lastUsedAt: now })
        .where(eq(oauthGrants.id, row.grantId))
    }
    return {
      user: {
        id: row.id,
        name: row.name,
        email: row.email,
        organizationId: row.organizationId,
        role: row.role as Role,
        mustChangePassword: row.mustChangePassword,
      },
      grantId: row.grantId,
      clientId: row.clientId,
      resource: row.resource,
      expiresAt: row.expiresAt,
    }
  }

  private async issue(
    grantId: string,
    resource: string,
  ): Promise<TokenResponse> {
    const now = this.clock.now()
    await this.purgeExpired(now)
    const access = randomToken()
    const refresh = randomToken()
    await this.db.insert(oauthTokens).values([
      {
        tokenHash: hashToken(access),
        grantId,
        kind: 'ACCESS',
        resource,
        expiresAt: new Date(now.getTime() + ACCESS_TOKEN_TTL_MS),
        createdAt: now,
      },
      {
        tokenHash: hashToken(refresh),
        grantId,
        kind: 'REFRESH',
        resource,
        expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_MS),
        createdAt: now,
      },
    ])
    return {
      access_token: access,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_MS / 1000,
      refresh_token: refresh,
      scope: OAUTH_SCOPE,
    }
  }

  /**
   * Apaga tokens e códigos vencidos e clientes nunca autorizados, no máximo uma vez por hora,
   * a cada emissão de token ou registro de cliente. Um refresh girado é guardado até vencer: é
   * ele que detecta o reuso (MCPS-04).
   */
  async purgeExpired(now: Date): Promise<void> {
    if (now.getTime() - this.lastPurgeAt < PURGE_INTERVAL_MS) return
    this.lastPurgeAt = now.getTime()
    await this.db.delete(oauthTokens).where(lte(oauthTokens.expiresAt, now))
    await this.db.delete(oauthCodes).where(lte(oauthCodes.expiresAt, now))
    // Cliente que se registrou e nunca foi autorizado: o registro dinâmico não acumula sem fim.
    await this.db
      .delete(oauthClients)
      .where(
        and(
          lte(
            oauthClients.createdAt,
            new Date(now.getTime() - UNUSED_CLIENT_TTL_MS),
          ),
          notExists(
            this.db
              .select({ id: oauthGrants.id })
              .from(oauthGrants)
              .where(eq(oauthGrants.clientId, oauthClients.id)),
          ),
        ),
      )
  }
}

function invalidRequest(): OAuthEndpointError {
  return new OAuthEndpointError(400, 'invalid_request', 'Parâmetros inválidos')
}

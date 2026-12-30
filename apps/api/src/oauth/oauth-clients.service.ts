import { randomUUID } from 'node:crypto'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { Clock } from '../common/clock'
import { type AppDatabase, SYSTEM_DB } from '../database/database.module'
import { oauthClients } from '../database/schema'
import { CIMD_FETCHER, type CimdFetcher } from './cimd-fetcher'
import { OAuthEndpointError } from './oauth-error'
import { isAllowedRedirectUri } from './redirect-uri'

export interface OAuthClient {
  id: string
  name: string
  redirectUris: string[]
}

export const CIMD_CACHE_MS = 24 * 60 * 60 * 1000
const NAME_MAX = 100
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const ALLOWED_GRANTS = ['authorization_code', 'refresh_token']

const redirectUris = z
  .array(z.string().max(2048))
  .min(1)
  .max(10)
  .refine((uris) => uris.every(isAllowedRedirectUri))

const registrationSchema = z.looseObject({
  redirect_uris: redirectUris,
  client_name: z.string().max(500).optional(),
  grant_types: z.array(z.string()).optional(),
  response_types: z.array(z.string()).optional(),
})

const metadataDocumentSchema = z.looseObject({
  client_id: z.string(),
  client_name: z.string().max(500).optional(),
  redirect_uris: redirectUris,
})

function clientName(raw: string | undefined, fallback: string): string {
  const name = raw?.trim().slice(0, NAME_MAX)
  return name ? name : fallback.slice(0, NAME_MAX)
}

/** Registro dinâmico (RFC 7591) e Client ID Metadata Documents; só clientes públicos com PKCE (AD-141). */
@Injectable()
export class OAuthClientsService {
  private readonly logger = new Logger('OAuth')

  constructor(
    @Inject(SYSTEM_DB) private readonly db: AppDatabase,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(CIMD_FETCHER) private readonly fetcher: CimdFetcher,
  ) {}

  async register(body: unknown): Promise<Record<string, unknown>> {
    const parsed = registrationSchema.safeParse(body)
    if (!parsed.success) {
      throw new OAuthEndpointError(
        400,
        parsed.error.issues.some((issue) => issue.path[0] === 'redirect_uris')
          ? 'invalid_redirect_uri'
          : 'invalid_client_metadata',
        'redirect_uris deve ter de 1 a 10 endereços https, http em localhost ou de app nativo, sem fragmento',
      )
    }
    const input = parsed.data
    const grantTypes = input.grant_types ?? ['authorization_code']
    if (grantTypes.some((grant) => !ALLOWED_GRANTS.includes(grant))) {
      throw new OAuthEndpointError(
        400,
        'invalid_client_metadata',
        'grant_types aceitos: authorization_code e refresh_token',
      )
    }
    if (input.response_types?.some((type) => type !== 'code')) {
      throw new OAuthEndpointError(
        400,
        'invalid_client_metadata',
        'response_types aceito: code',
      )
    }
    const id = randomUUID()
    const now = this.clock.now()
    const name = clientName(input.client_name, 'Aplicativo MCP')
    await this.db.insert(oauthClients).values({
      id,
      kind: 'DYNAMIC',
      name,
      redirectUris: input.redirect_uris,
      createdAt: now,
    })
    this.logger.log(`oauth client registered client=${id}`)
    return {
      client_id: id,
      client_id_issued_at: Math.floor(now.getTime() / 1000),
      client_name: name,
      redirect_uris: input.redirect_uris,
      grant_types: grantTypes,
      response_types: ['code'],
      // Sempre cliente público: o NinBI não emite client_secret.
      token_endpoint_auth_method: 'none',
    }
  }

  /** O cliente do `client_id`: registrado (UUID) ou documento https; nulo quando não se identifica. */
  async resolve(clientId: string): Promise<OAuthClient | null> {
    if (UUID_PATTERN.test(clientId)) {
      const [row] = await this.db
        .select()
        .from(oauthClients)
        .where(eq(oauthClients.id, clientId.toLowerCase()))
      return row && row.kind === 'DYNAMIC'
        ? { id: row.id, name: row.name, redirectUris: row.redirectUris }
        : null
    }
    if (!clientId.startsWith('https://')) return null
    let url: URL
    try {
      url = new URL(clientId)
    } catch {
      return null
    }
    if (url.hash || url.href !== clientId) return null

    const [cached] = await this.db
      .select()
      .from(oauthClients)
      .where(eq(oauthClients.id, clientId))
    const now = this.clock.now()
    if (
      cached?.metadataFetchedAt &&
      now.getTime() - cached.metadataFetchedAt.getTime() < CIMD_CACHE_MS
    ) {
      return {
        id: cached.id,
        name: cached.name,
        redirectUris: cached.redirectUris,
      }
    }

    let document: unknown
    try {
      document = await this.fetcher.fetch(clientId)
    } catch (error) {
      this.logger.warn(
        `oauth cimd failed client=${clientId} reason=${error instanceof Error ? error.message : 'erro'}`,
      )
      return null
    }
    const parsed = metadataDocumentSchema.safeParse(document)
    if (!parsed.success || parsed.data.client_id !== clientId) {
      this.logger.warn(`oauth cimd invalid client=${clientId}`)
      return null
    }
    const values = {
      name: clientName(parsed.data.client_name, url.hostname),
      redirectUris: parsed.data.redirect_uris,
      metadataFetchedAt: now,
    }
    await this.db
      .insert(oauthClients)
      .values({
        id: clientId,
        kind: 'METADATA_DOCUMENT',
        createdAt: now,
        ...values,
      })
      .onConflictDoUpdate({ target: oauthClients.id, set: values })
    return { id: clientId, ...values }
  }
}

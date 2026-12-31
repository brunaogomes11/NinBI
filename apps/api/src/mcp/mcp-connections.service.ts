import { Inject, Injectable } from '@nestjs/common'
import {
  type McpConnectionCreate,
  type McpConnectionDto,
  type McpConnectionUpdate,
  MESSAGES,
} from '@ninbi/contracts'
import { asc, eq } from 'drizzle-orm'
import { AppError } from '../common/app-error'
import { type AppDatabase, DB } from '../database/database.module'
import { mcpConnections } from '../database/schema'
import { OrganizationLimits } from '../limits/organization-limits'
import { AddressPolicy } from '../network/address-policy'
import { assertAllowedUrl } from '../network/assert-allowed-url'

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

function notFound() {
  return new AppError(404, 'CONNECTION_NOT_FOUND', MESSAGES.connectionNotFound)
}

type McpConnectionRow = typeof mcpConnections.$inferSelect

/** O que sai pela API: a organização não vai na resposta. */
function toDto({ id, name, endpoint, enabledTools }: McpConnectionRow) {
  return { id, name, endpoint, enabledTools }
}

@Injectable()
export class McpConnectionsService {
  constructor(
    @Inject(DB) private readonly db: AppDatabase,
    @Inject(AddressPolicy) private readonly policy: AddressPolicy,
    @Inject(OrganizationLimits) private readonly limits: OrganizationLimits,
  ) {}

  async list(manage: boolean): Promise<McpConnectionDto[]> {
    if (manage) {
      const rows = await this.db
        .select()
        .from(mcpConnections)
        .orderBy(asc(mcpConnections.name))
      return rows.map(toDto)
    }
    return this.db
      .select({ id: mcpConnections.id, name: mcpConnections.name })
      .from(mcpConnections)
      .orderBy(asc(mcpConnections.name))
  }

  async get(id: string) {
    if (!UUID_PATTERN.test(id)) throw notFound()
    const [connection] = await this.db
      .select()
      .from(mcpConnections)
      .where(eq(mcpConnections.id, id))
    if (!connection) throw notFound()
    return toDto(connection)
  }

  async create(organizationId: string, input: McpConnectionCreate) {
    await assertAllowedUrl(this.policy, input.endpoint, 'endpoint')
    const [connection] = await this.db.transaction(async (tx) => {
      await this.limits.assertRoomForConnection(tx, organizationId)
      return tx.insert(mcpConnections).values(input).returning()
    })
    if (!connection) throw new Error('Conexão MCP não inserida')
    return toDto(connection)
  }

  async update(id: string, input: McpConnectionUpdate) {
    if (!UUID_PATTERN.test(id)) throw notFound()
    const { endpoint, enabledTools, name } = input
    const updates = {
      name,
      endpoint,
      enabledTools:
        endpoint !== undefined
          ? []
          : enabledTools && [...new Set(enabledTools)],
    }
    if (Object.values(updates).every((value) => value === undefined))
      return this.get(id)
    if (endpoint !== undefined)
      await assertAllowedUrl(this.policy, endpoint, 'endpoint')
    const [connection] = await this.db
      .update(mcpConnections)
      .set(updates)
      .where(eq(mcpConnections.id, id))
      .returning()
    if (!connection) throw notFound()
    return toDto(connection)
  }
}

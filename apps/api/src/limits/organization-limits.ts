import { type ErrorCode, MESSAGES } from '@ninbi/contracts'
import { and, count, eq, gt, ne, type SQL, sql } from 'drizzle-orm'
import { AppError } from '../common/app-error'
import type { Clock } from '../common/clock'
import type { OrganizationLimitsConfig } from '../config/env'
import type { AppDatabase } from '../database/database.module'
import {
  connections,
  dashboards,
  invitations,
  mcpConnections,
  memberships,
} from '../database/schema'

/** A contagem e o que ela libera ficam na mesma transação. */
export type LimitTransaction = Pick<AppDatabase, 'execute' | 'select'>

type Resource = 'members' | 'connections' | 'dashboards'

const REFUSALS: Record<
  Resource,
  { code: ErrorCode; message: (max: number) => string }
> = {
  members: {
    code: 'MEMBER_LIMIT_REACHED',
    message: MESSAGES.memberLimitReached,
  },
  connections: {
    code: 'CONNECTION_LIMIT_REACHED',
    message: MESSAGES.connectionLimitReached,
  },
  dashboards: {
    code: 'DASHBOARD_LIMIT_REACHED',
    message: MESSAGES.dashboardLimitReached,
  },
}

/**
 * Recusa criar além do limite da organização (SEG-04). Só vale para o que nasce: quem já passou
 * do limite, por exemplo porque ele diminuiu, continua funcionando.
 */
export class OrganizationLimits {
  constructor(
    private readonly max: OrganizationLimitsConfig,
    private readonly clock: Clock,
  ) {}

  /**
   * Trava a contagem de membros até o fim da transação. Quem decide pela situação de um convite
   * ou membro trava antes de lê-la: ela pode mudar enquanto espera.
   */
  lockMembers(tx: LimitTransaction, organizationId: string): Promise<void> {
    return this.lock(tx, organizationId, 'members')
  }

  /** Lugar para mais um convite ou membro reativado; o convite válido já ocupa o dele. */
  async assertRoomToInvite(
    tx: LimitTransaction,
    organizationId: string,
    exceptInvitationId?: string,
  ): Promise<void> {
    await this.lock(tx, organizationId, 'members')
    this.assert(
      'members',
      await this.membersAndInvitations(tx, organizationId, exceptInvitationId),
    )
  }

  /** Quem aceita um convite já tinha o lugar guardado: conta só os membros ativos. */
  async assertRoomToJoin(
    tx: LimitTransaction,
    organizationId: string,
  ): Promise<void> {
    await this.lock(tx, organizationId, 'members')
    this.assert('members', await this.activeMembers(tx, organizationId))
  }

  /** Bancos e servidores MCP somam no mesmo limite. */
  async assertRoomForConnection(
    tx: LimitTransaction,
    organizationId: string,
  ): Promise<void> {
    await this.lock(tx, organizationId, 'connections')
    const databases = await total(
      tx,
      connections,
      eq(connections.organizationId, organizationId),
    )
    const mcp = await total(
      tx,
      mcpConnections,
      eq(mcpConnections.organizationId, organizationId),
    )
    this.assert('connections', databases + mcp)
  }

  async assertRoomForDashboard(
    tx: LimitTransaction,
    organizationId: string,
  ): Promise<void> {
    await this.lock(tx, organizationId, 'dashboards')
    this.assert(
      'dashboards',
      await total(
        tx,
        dashboards,
        eq(dashboards.organizationId, organizationId),
      ),
    )
  }

  /** "3 de 25", na aba Membros. */
  async memberUsage(
    db: LimitTransaction,
    organizationId: string,
  ): Promise<{ used: number; max: number }> {
    return {
      used: await this.membersAndInvitations(db, organizationId),
      max: this.max.members,
    }
  }

  private assert(resource: Resource, used: number): void {
    const max = this.max[resource]
    if (used < max) return
    const { code, message } = REFUSALS[resource]
    throw new AppError(409, code, message(max))
  }

  /** Um pedido por vez, até o fim da transação: dois não passam juntos pela contagem. */
  private async lock(
    tx: LimitTransaction,
    organizationId: string,
    resource: Resource,
  ): Promise<void> {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`limit:${resource}:${organizationId}`}))`,
    )
  }

  private activeMembers(
    tx: LimitTransaction,
    organizationId: string,
  ): Promise<number> {
    return total(
      tx,
      memberships,
      and(
        eq(memberships.organizationId, organizationId),
        eq(memberships.status, 'ACTIVE'),
      ),
    )
  }

  private async membersAndInvitations(
    tx: LimitTransaction,
    organizationId: string,
    exceptInvitationId?: string,
  ): Promise<number> {
    const invited = await total(
      tx,
      invitations,
      and(
        eq(invitations.organizationId, organizationId),
        gt(invitations.expiresAt, this.clock.now()),
        exceptInvitationId ? ne(invitations.id, exceptInvitationId) : undefined,
      ),
    )
    return (await this.activeMembers(tx, organizationId)) + invited
  }
}

type LimitedTable =
  | typeof connections
  | typeof dashboards
  | typeof invitations
  | typeof mcpConnections
  | typeof memberships

async function total(
  tx: LimitTransaction,
  table: LimitedTable,
  where: SQL | undefined,
): Promise<number> {
  const [row] = await tx.select({ total: count() }).from(table).where(where)
  return row?.total ?? 0
}

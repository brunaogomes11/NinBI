import { Inject, Injectable, Logger } from '@nestjs/common'
import {
  MESSAGES,
  type NewTenantInput,
  type PlatformInvitationSentDto,
  type PlatformOrganizationDto,
} from '@ninbi/contracts'
import { count, desc, eq, getTableColumns, type SQL, sql } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import { AccountEmails } from '../accounts/account-emails'
import { INVITATION_TTL_MS } from '../accounts/invitations.service'
import type { Account } from '../auth/session.service'
import { AppError } from '../common/app-error'
import { Clock } from '../common/clock'
import { hashToken, randomToken } from '../common/tokens'
import { type AppDatabase, SYSTEM_DB } from '../database/database.module'
import {
  connections,
  dashboards,
  invitations,
  mcpConnections,
  memberships,
  organizations,
} from '../database/schema'
import { OrganizationLimits } from '../limits/organization-limits'
import { blockOf } from '../organizations/organization-block'

type Transaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0]

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

/** O que o operador faz com as organizações. Lê só contagens: nunca o conteúdo (PLAT-03). */
@Injectable()
export class PlatformService {
  private readonly logger = new Logger('Platform')

  constructor(
    @Inject(SYSTEM_DB) private readonly db: AppDatabase,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(AccountEmails) private readonly emails: AccountEmails,
    @Inject(OrganizationLimits) private readonly limits: OrganizationLimits,
  ) {}

  async list(): Promise<PlatformOrganizationDto[]> {
    const [rows, pending] = await Promise.all([
      this.db
        .select({
          ...getTableColumns(organizations),
          members: rowsIn(memberships, sql` and t.status = 'ACTIVE'`),
          databases: rowsIn(connections),
          mcpServers: rowsIn(mcpConnections),
          dashboards: rowsIn(dashboards),
        })
        .from(organizations)
        .orderBy(desc(organizations.createdAt), organizations.slug),
      this.db
        .select({
          organizationId: invitations.organizationId,
          email: invitations.email,
          expiresAt: invitations.expiresAt,
        })
        .from(invitations)
        .where(eq(invitations.role, 'ADMIN')),
    ])
    return rows.map((row) => {
      const blocked = blockOf(row)
      const invited =
        row.members === 0 &&
        pending.find((item) => item.organizationId === row.id)
      return {
        id: row.id,
        name: row.name,
        slug: row.slug,
        createdAt: row.createdAt.toISOString(),
        members: row.members,
        connections: row.databases + row.mcpServers,
        dashboards: row.dashboards,
        ...(blocked && { blocked }),
        ...(invited && {
          firstAdmin: {
            email: invited.email,
            expiresAt: invited.expiresAt.toISOString(),
          },
        }),
      }
    })
  }

  /** Cria a organização vazia e convida o primeiro Admin. O operador não vira membro (PLAT-04). */
  async create(
    operator: Account,
    { name, slug, adminEmail }: NewTenantInput,
  ): Promise<PlatformInvitationSentDto> {
    const token = randomToken()
    const organization = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(organizations)
        .values({ name, slug })
        .onConflictDoNothing()
        .returning()
      if (!created) {
        throw new AppError(409, 'SLUG_TAKEN', MESSAGES.slugTaken, {
          slug: MESSAGES.slugTaken,
        })
      }
      await this.insertInvitation(tx, operator, created.id, adminEmail, token)
      return created
    })
    this.log('created', organization.id, operator)
    return this.sendInvitation(operator, organization.name, adminEmail, token)
  }

  /**
   * Novo convite para o primeiro Admin, no lugar do anterior. Só enquanto a organização não tem
   * ninguém: depois, quem convida é o Admin dela, e o operador não consegue se pôr dentro (PLAT-05).
   */
  async inviteFirstAdmin(
    operator: Account,
    id: string,
    email: string,
  ): Promise<PlatformInvitationSentDto> {
    const organization = await this.find(id)
    const token = randomToken()
    await this.db.transaction(async (tx) => {
      // A mesma trava de quem aceita um convite.
      await this.limits.lockMembers(tx, organization.id)
      const [members] = await tx
        .select({ total: count() })
        .from(memberships)
        .where(eq(memberships.organizationId, organization.id))
      if (members?.total !== 0) {
        throw new AppError(
          409,
          'ORGANIZATION_HAS_MEMBERS',
          MESSAGES.organizationHasMembers,
        )
      }
      await tx
        .delete(invitations)
        .where(eq(invitations.organizationId, organization.id))
      await this.insertInvitation(tx, operator, organization.id, email, token)
    })
    this.log('first admin invited', organization.id, operator)
    return this.sendInvitation(operator, organization.name, email, token)
  }

  async suspend(operator: Account, id: string): Promise<void> {
    await this.setSuspendedAt(id, this.clock.now())
    this.log('suspended', id, operator)
  }

  async reactivate(operator: Account, id: string): Promise<void> {
    await this.setSuspendedAt(id, null)
    this.log('reactivated', id, operator)
  }

  private async setSuspendedAt(id: string, at: Date | null): Promise<void> {
    const { id: organizationId } = await this.find(id)
    await this.db
      .update(organizations)
      .set({ suspendedAt: at })
      .where(eq(organizations.id, organizationId))
  }

  private async find(id: string) {
    const [organization] = UUID_PATTERN.test(id)
      ? await this.db
          .select()
          .from(organizations)
          .where(eq(organizations.id, id))
      : []
    if (!organization) {
      throw new AppError(
        404,
        'ORGANIZATION_NOT_FOUND',
        MESSAGES.organizationNotFound,
      )
    }
    return organization
  }

  private async insertInvitation(
    tx: Transaction,
    operator: Account,
    organizationId: string,
    email: string,
    token: string,
  ): Promise<void> {
    await tx.insert(invitations).values({
      organizationId,
      email,
      role: 'ADMIN',
      tokenHash: hashToken(token),
      invitedBy: operator.id,
      expiresAt: new Date(this.clock.now().getTime() + INVITATION_TTL_MS),
    })
  }

  private async sendInvitation(
    operator: Account,
    organizationName: string,
    email: string,
    token: string,
  ): Promise<PlatformInvitationSentDto> {
    const emailSent = await this.emails.invitation(email, {
      token,
      organizationName,
      invitedBy: operator.name,
      role: 'ADMIN',
    })
    return { emailSent }
  }

  private log(action: string, organizationId: string, operator: Account): void {
    this.logger.log(
      `organization ${action} org=${organizationId} operator=${operator.id}`,
    )
  }
}

/** Quantas linhas da tabela são da organização. */
function rowsIn(table: PgTable, only: SQL = sql``) {
  return sql<number>`(select count(*)::int from ${table} t where t.organization_id = "organizations"."id"${only})`
}

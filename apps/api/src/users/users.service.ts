import { Inject, Injectable } from '@nestjs/common'
import {
  MESSAGES,
  type MemberUsageDto,
  type Role,
  type UserDto,
} from '@ninbi/contracts'
import { and, eq, sql } from 'drizzle-orm'
import { AppError } from '../common/app-error'
import { type AppDatabase, DB } from '../database/database.module'
import { type Membership, memberships, users } from '../database/schema'
import { OrganizationLimits } from '../limits/organization-limits'
import { OAuthGrantsService } from '../oauth/oauth-grants.service'

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function notFound(): AppError {
  return new AppError(404, 'NOT_FOUND', MESSAGES.userNotFound)
}

/** O membro como a tela o mostra: a conta, com o papel e a situação nesta organização. */
const memberColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: memberships.role,
  status: memberships.status,
  mustChangePassword: users.mustChangePassword,
}

@Injectable()
export class UsersService {
  constructor(
    @Inject(DB) private readonly db: AppDatabase,
    @Inject(OAuthGrantsService) private readonly grants: OAuthGrantsService,
    @Inject(OrganizationLimits) private readonly limits: OrganizationLimits,
  ) {}

  async list(): Promise<UserDto[]> {
    return this.members().orderBy(sql`lower(${users.name})`, users.name)
  }

  private members() {
    return this.db
      .select(memberColumns)
      .from(users)
      .innerJoin(memberships, eq(memberships.userId, users.id))
      .$dynamic()
  }

  private async member(id: string): Promise<UserDto> {
    const [row] = await this.members().where(eq(users.id, id))
    if (!row) throw notFound()
    return row
  }

  async changeRole(id: string, role: Role): Promise<UserDto> {
    return this.updateGuardingLastAdmin(id, { role }, () => role !== 'ADMIN')
  }

  async deactivate(id: string): Promise<UserDto> {
    const updated = await this.updateGuardingLastAdmin(
      id,
      { status: 'DISABLED' },
      () => true,
    )
    // A sessão é da pessoa e continua: ela só deixa de abrir esta organização (MEMB-04). Os
    // aplicativos MCP que ela autorizou aqui caem (MCPS-07).
    await this.grants.revokeAllInOrganization(id)
    return updated
  }

  usage(organizationId: string): Promise<MemberUsageDto> {
    return this.limits.memberUsage(this.db, organizationId)
  }

  async reactivate(organizationId: string, id: string): Promise<UserDto> {
    if (!UUID_PATTERN.test(id)) throw notFound()
    await this.db.transaction(async (tx) => {
      await this.limits.lockMembers(tx, organizationId)
      const [target] = await tx
        .select({ status: memberships.status })
        .from(memberships)
        .where(eq(memberships.userId, id))
      if (!target) throw notFound()
      if (target.status === 'ACTIVE') return
      await this.limits.assertRoomToInvite(tx, organizationId)
      await tx
        .update(memberships)
        .set({ status: 'ACTIVE', updatedAt: sql`now()` })
        .where(eq(memberships.userId, id))
    })
    return this.member(id)
  }

  /**
   * Aplica a mudança travando as linhas dos Admins ativos (`FOR UPDATE`): se ela
   * tirar um Admin ativo (`removesAdmin`) e ele for o último, recusa com 409.
   */
  private async updateGuardingLastAdmin(
    id: string,
    changes: Partial<Pick<Membership, 'role' | 'status'>>,
    removesAdmin: () => boolean,
  ): Promise<UserDto> {
    if (!UUID_PATTERN.test(id)) throw notFound()
    await this.db.transaction(async (tx) => {
      const activeAdmins = await tx
        .select({ id: memberships.userId })
        .from(memberships)
        .where(
          and(eq(memberships.role, 'ADMIN'), eq(memberships.status, 'ACTIVE')),
        )
        .for('update')
      const [target] = await tx
        .select()
        .from(memberships)
        .where(eq(memberships.userId, id))
        .for('update')
      if (!target) throw notFound()

      const isActiveAdmin = activeAdmins.some((admin) => admin.id === id)
      if (isActiveAdmin && removesAdmin() && activeAdmins.length <= 1) {
        throw new AppError(409, 'LAST_ADMIN', MESSAGES.lastAdmin)
      }
      await tx
        .update(memberships)
        .set({ ...changes, updatedAt: sql`now()` })
        .where(eq(memberships.userId, id))
    })
    return this.member(id)
  }
}

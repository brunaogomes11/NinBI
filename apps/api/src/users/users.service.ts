import { randomUUID } from 'node:crypto'
import { Inject, Injectable } from '@nestjs/common'
import {
  MESSAGES,
  type NewUserInput,
  type Role,
  type UserDto,
} from '@ninbi/contracts'
import { and, eq, ne, sql } from 'drizzle-orm'
import { AccountPasswordService } from '../auth/account-password.service'
import { PasswordHasher } from '../auth/password-hasher'
import { SessionService } from '../auth/session.service'
import { AppError } from '../common/app-error'
import { type AppDatabase, DB } from '../database/database.module'
import { isUniqueViolation } from '../database/pg-errors'
import { type Membership, memberships, users } from '../database/schema'
import { currentOrganizationId } from '../database/tenant-context'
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
    @Inject(PasswordHasher) private readonly hasher: PasswordHasher,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(OAuthGrantsService) private readonly grants: OAuthGrantsService,
    @Inject(AccountPasswordService)
    private readonly passwords: AccountPasswordService,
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

  async create(input: NewUserInput): Promise<UserDto> {
    const passwordHash = await this.hasher.hash(input.temporaryPassword)
    // O id nasce aqui: o banco só mostra a conta a esta organização depois da participação.
    const id = randomUUID()
    try {
      await this.db.transaction(async (tx) => {
        await tx.insert(users).values({
          id,
          name: input.name,
          email: input.email,
          passwordHash,
          mustChangePassword: true,
        })
        await tx.insert(memberships).values({ userId: id, role: input.role })
      })
      return await this.member(id)
    } catch (error) {
      // O índice único em lower(email) decide a corrida entre dois cadastros iguais.
      if (isUniqueViolation(error)) {
        throw new AppError(409, 'EMAIL_TAKEN', MESSAGES.emailTaken)
      }
      throw error
    }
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

  async reactivate(id: string): Promise<UserDto> {
    if (!UUID_PATTERN.test(id)) throw notFound()
    const [updated] = await this.db
      .update(memberships)
      .set({ status: 'ACTIVE', updatedAt: sql`now()` })
      .where(and(eq(memberships.userId, id), ne(memberships.status, 'PENDING')))
      .returning()
    if (!updated) {
      await this.member(id) // 404 quando não é membro
      throw new AppError(
        409,
        'REGISTRATION_STATUS_CONFLICT',
        'Aprove o cadastro com uma senha provisória',
      )
    }
    return this.member(id)
  }

  async approveRegistration(
    id: string,
    temporaryPassword: string,
  ): Promise<UserDto> {
    if (!UUID_PATTERN.test(id)) throw notFound()
    const passwordHash = await this.hasher.hash(temporaryPassword)
    const updated = await this.db.transaction(async (tx) => {
      const [approved] = await tx
        .update(memberships)
        .set({ status: 'ACTIVE', updatedAt: sql`now()` })
        .where(
          and(eq(memberships.userId, id), eq(memberships.status, 'PENDING')),
        )
        .returning()
      if (!approved) return false
      await tx
        .update(users)
        .set({ passwordHash, mustChangePassword: true, updatedAt: sql`now()` })
        .where(eq(users.id, id))
      return true
    })
    if (!updated) {
      await this.member(id) // 404 quando não é membro
      throw new AppError(
        409,
        'REGISTRATION_STATUS_CONFLICT',
        'O cadastro já foi aprovado',
      )
    }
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
      if (target.status === 'PENDING') {
        throw new AppError(
          409,
          'REGISTRATION_STATUS_CONFLICT',
          'Aprove o cadastro com uma senha provisória',
        )
      }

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

  async resetPassword(id: string, temporaryPassword: string): Promise<void> {
    const organizationId = currentOrganizationId()
    if (!organizationId || !UUID_PATTERN.test(id)) throw notFound()
    const passwordHash = await this.hasher.hash(temporaryPassword)
    await this.passwords.setTemporary(organizationId, id, passwordHash)
    await this.sessions.revokeAllForUser(id)
    // A senha provisória vale como troca de senha: os aplicativos autorizados caem (AD-148).
    await this.grants.revokeAllForUser(id)
  }
}

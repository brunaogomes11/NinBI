import { Inject, Injectable, Logger } from '@nestjs/common'
import { type AuthorizedAppDto, can, MESSAGES } from '@ninbi/contracts'
import { and, desc, eq, isNull } from 'drizzle-orm'
import type { SessionUser } from '../auth/session.service'
import { AppError } from '../common/app-error'
import { Clock } from '../common/clock'
import { type AppDatabase, DB, SYSTEM_DB } from '../database/database.module'
import {
  oauthClients,
  oauthCodes,
  oauthGrants,
  oauthTokens,
  users,
} from '../database/schema'

/** O banco ou uma transação já aberta nele. */
type GrantsDatabase = Pick<AppDatabase, 'select' | 'transaction'>

/** Aplicativos autorizados: listar e revogar (MCPS-07, MCPS-08). */
@Injectable()
export class OAuthGrantsService {
  private readonly logger = new Logger('OAuth')

  constructor(
    @Inject(DB) private readonly db: AppDatabase,
    @Inject(SYSTEM_DB) private readonly system: AppDatabase,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  async list(user: SessionUser, all: boolean): Promise<AuthorizedAppDto[]> {
    if (all && !can(user.role, 'users.manage')) {
      throw new AppError(403, 'FORBIDDEN', MESSAGES.forbiddenRoute)
    }
    const active = isNull(oauthGrants.revokedAt)
    const rows = await this.db
      .select({
        id: oauthGrants.id,
        clientId: oauthGrants.clientId,
        clientName: oauthClients.name,
        userId: oauthGrants.userId,
        userName: users.name,
        createdAt: oauthGrants.createdAt,
        lastUsedAt: oauthGrants.lastUsedAt,
      })
      .from(oauthGrants)
      .innerJoin(oauthClients, eq(oauthClients.id, oauthGrants.clientId))
      .innerJoin(users, eq(users.id, oauthGrants.userId))
      .where(all ? active : and(active, eq(oauthGrants.userId, user.id)))
      .orderBy(desc(oauthGrants.createdAt), desc(oauthGrants.id))
    return rows.map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
      lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    }))
  }

  /** Dono ou quem gerencia usuários; grant de outro aparece como inexistente para os demais. */
  async revoke(user: SessionUser, grantId: string): Promise<void> {
    const [row] = /^[0-9a-f-]{36}$/i.test(grantId)
      ? await this.db
          .select({ userId: oauthGrants.userId })
          .from(oauthGrants)
          .where(
            and(eq(oauthGrants.id, grantId), isNull(oauthGrants.revokedAt)),
          )
      : []
    if (!row || (row.userId !== user.id && !can(user.role, 'users.manage'))) {
      throw new AppError(
        404,
        'OAUTH_GRANT_NOT_FOUND',
        MESSAGES.oauthGrantNotFound,
      )
    }
    await this.revokeGrant(grantId)
    this.logger.log(`oauth grant revoked grant=${grantId} by=${user.id}`)
  }

  /** Marca o grant como revogado e apaga seus tokens e códigos: vale na chamada seguinte. */
  async revokeGrant(
    grantId: string,
    db: Pick<AppDatabase, 'transaction'> = this.system,
  ): Promise<void> {
    await db.transaction(async (tx) => {
      await tx
        .update(oauthGrants)
        .set({ revokedAt: this.clock.now() })
        .where(and(eq(oauthGrants.id, grantId), isNull(oauthGrants.revokedAt)))
      await tx.delete(oauthTokens).where(eq(oauthTokens.grantId, grantId))
      await tx.delete(oauthCodes).where(eq(oauthCodes.grantId, grantId))
    })
  }

  /** Em todas as organizações: para quando a senha da conta muda (AD-148). */
  async revokeAllForUser(
    userId: string,
    db: GrantsDatabase = this.system,
  ): Promise<void> {
    await this.revokeAllIn(db, userId, db)
  }

  /** Só nesta organização: para quando a pessoa é desativada nela (MEMB-04). */
  async revokeAllInOrganization(userId: string): Promise<void> {
    await this.revokeAllIn(this.db, userId)
  }

  private async revokeAllIn(
    from: Pick<AppDatabase, 'select'>,
    userId: string,
    db?: GrantsDatabase,
  ): Promise<void> {
    const rows = await from
      .select({ id: oauthGrants.id })
      .from(oauthGrants)
      .where(and(eq(oauthGrants.userId, userId), isNull(oauthGrants.revokedAt)))
    for (const row of rows) await this.revokeGrant(row.id, db)
  }
}

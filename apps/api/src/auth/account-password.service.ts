import { Inject, Injectable } from '@nestjs/common'
import { MESSAGES } from '@ninbi/contracts'
import { eq, sql } from 'drizzle-orm'
import { AppError } from '../common/app-error'
import { type AppDatabase, SYSTEM_DB } from '../database/database.module'
import { memberships, users } from '../database/schema'

/** A senha é da conta, e a conta pode ser de várias organizações: por isso olha além da atual. */
@Injectable()
export class AccountPasswordService {
  constructor(@Inject(SYSTEM_DB) private readonly db: AppDatabase) {}

  /**
   * Grava a senha provisória escolhida por um Admin da organização. Recusa quando a pessoa também
   * participa de outra: com a senha dela, o Admin entraria lá.
   */
  async setTemporary(
    organizationId: string,
    userId: string,
    passwordHash: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      // A mesma trava de quem cria organização: a conferência vale até a senha ser gravada.
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .for('update')
      const rows = await tx
        .select({ organizationId: memberships.organizationId })
        .from(memberships)
        .where(eq(memberships.userId, userId))
      if (!rows.some((row) => row.organizationId === organizationId)) {
        throw new AppError(404, 'NOT_FOUND', MESSAGES.userNotFound)
      }
      if (rows.length > 1) {
        throw new AppError(
          409,
          'INVALID_OPERATION',
          MESSAGES.passwordOfSharedAccount,
        )
      }
      await tx
        .update(users)
        .set({ passwordHash, mustChangePassword: true, updatedAt: sql`now()` })
        .where(eq(users.id, userId))
    })
  }
}

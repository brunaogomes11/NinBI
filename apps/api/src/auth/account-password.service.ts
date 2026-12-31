import { Inject, Injectable } from '@nestjs/common'
import { MESSAGES } from '@ninbi/contracts'
import { and, eq, sql } from 'drizzle-orm'
import { AppError } from '../common/app-error'
import { type AppDatabase, SYSTEM_DB } from '../database/database.module'
import { type Membership, memberships, users } from '../database/schema'

/** A senha é da conta, e a conta pode ser de várias organizações: por isso olha além da atual. */
@Injectable()
export class AccountPasswordService {
  constructor(@Inject(SYSTEM_DB) private readonly db: AppDatabase) {}

  /** Troca a senha de um membro pela provisória que o Admin da organização escolheu. */
  async setTemporary(
    organizationId: string,
    userId: string,
    passwordHash: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const status = await this.lockExclusive(tx, organizationId, userId)
      if (status === 'PENDING') {
        throw statusConflict('Aprove o cadastro com uma senha provisória')
      }
      await setPassword(tx, userId, passwordHash)
    })
  }

  /** Aprova o cadastro pendente e lhe dá a primeira senha, provisória. */
  async approve(
    organizationId: string,
    userId: string,
    passwordHash: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      const status = await this.lockExclusive(tx, organizationId, userId)
      if (status !== 'PENDING') {
        throw statusConflict('O cadastro já foi aprovado')
      }
      await tx
        .update(memberships)
        .set({ status: 'ACTIVE', updatedAt: sql`now()` })
        .where(
          and(
            eq(memberships.userId, userId),
            eq(memberships.organizationId, organizationId),
          ),
        )
      await setPassword(tx, userId, passwordHash)
    })
  }

  /**
   * A situação do membro, com a conta travada até a transação acabar. Recusa quem também participa
   * de outra organização: com a senha da pessoa, o Admin entraria lá.
   */
  private async lockExclusive(
    tx: Transaction,
    organizationId: string,
    userId: string,
  ): Promise<Membership['status']> {
    // A mesma trava de quem cria organização: a conferência vale até a senha ser gravada.
    await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .for('update')
    const rows = await tx
      .select()
      .from(memberships)
      .where(eq(memberships.userId, userId))
    const member = rows.find((row) => row.organizationId === organizationId)
    if (!member) throw new AppError(404, 'NOT_FOUND', MESSAGES.userNotFound)
    if (rows.length > 1) {
      throw new AppError(
        409,
        'INVALID_OPERATION',
        MESSAGES.passwordOfSharedAccount,
      )
    }
    return member.status
  }
}

type Transaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0]

function setPassword(tx: Transaction, userId: string, passwordHash: string) {
  return tx
    .update(users)
    .set({ passwordHash, mustChangePassword: true, updatedAt: sql`now()` })
    .where(eq(users.id, userId))
}

function statusConflict(message: string): AppError {
  return new AppError(409, 'REGISTRATION_STATUS_CONFLICT', message)
}

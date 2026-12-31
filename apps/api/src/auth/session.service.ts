import { createHash, randomBytes } from 'node:crypto'
import { Inject, Injectable } from '@nestjs/common'
import type { Role } from '@ninbi/contracts'
import { and, eq, ne } from 'drizzle-orm'
import { Clock } from '../common/clock'
import { type AppDatabase, SYSTEM_DB } from '../database/database.module'
import { sessions, users } from '../database/schema'

export const SESSION_IDLE_LIMIT_MS = 7 * 24 * 60 * 60 * 1000

/** A pessoa da sessão, antes de a requisição escolher a organização. */
export interface Account {
  id: string
  name: string
  email: string
  mustChangePassword: boolean
}

export interface SessionUser extends Account {
  /** Organização em que a requisição age; `role` é o papel nela. */
  organizationId: string
  role: Role
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

@Injectable()
export class SessionService {
  constructor(
    @Inject(SYSTEM_DB) private readonly db: AppDatabase,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  async create(
    userId: string,
    db: Pick<AppDatabase, 'insert'> = this.db,
  ): Promise<{ token: string }> {
    const token = randomBytes(32).toString('base64url')
    const now = this.clock.now()
    await db.insert(sessions).values({
      tokenHash: hashToken(token),
      userId,
      createdAt: now,
      lastUsedAt: now,
    })
    return { token }
  }

  /**
   * Abre a sessão de um login só se a senha conferida ainda for a da conta; nulo quando ela mudou.
   * A trava faz a troca de senha esperar: a sessão nasce antes dela, e é encerrada, ou não nasce.
   */
  async createForLogin(
    userId: string,
    verifiedHash: string,
  ): Promise<{ token: string } | null> {
    return this.db.transaction(async (tx) => {
      const [user] = await tx
        .select({ passwordHash: users.passwordHash })
        .from(users)
        .where(eq(users.id, userId))
        .for('share')
      return user?.passwordHash === verifiedHash
        ? this.create(userId, tx)
        : null
    })
  }

  /** Devolve o usuário da sessão e renova o prazo; nulo quando a sessão não vale. */
  async resolve(token: string): Promise<Account | null> {
    const tokenHash = hashToken(token)
    const [row] = await this.db
      .select({
        lastUsedAt: sessions.lastUsedAt,
        id: users.id,
        name: users.name,
        email: users.email,
        mustChangePassword: users.mustChangePassword,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(eq(sessions.tokenHash, tokenHash))
    if (!row) return null

    const now = this.clock.now()
    if (now.getTime() - row.lastUsedAt.getTime() > SESSION_IDLE_LIMIT_MS) {
      return null
    }
    await this.db
      .update(sessions)
      .set({ lastUsedAt: now })
      .where(eq(sessions.tokenHash, tokenHash))
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      mustChangePassword: row.mustChangePassword,
    }
  }

  async revoke(token: string): Promise<void> {
    await this.db
      .delete(sessions)
      .where(eq(sessions.tokenHash, hashToken(token)))
  }

  async revokeAllForUser(userId: string): Promise<void> {
    await this.db.delete(sessions).where(eq(sessions.userId, userId))
  }

  /** Encerra as sessões do usuário em outros navegadores; a do token dado continua. */
  async revokeOthersForUser(userId: string, keepToken: string): Promise<void> {
    await this.db
      .delete(sessions)
      .where(
        and(
          eq(sessions.userId, userId),
          ne(sessions.tokenHash, hashToken(keepToken)),
        ),
      )
  }
}

import { MESSAGES } from '@ninbi/contracts'
import { eq, sql } from 'drizzle-orm'
import { AppError } from '../common/app-error'
import type { AppDatabase } from '../database/database.module'
import { signupRequests, users } from '../database/schema'

/** Vencido, usado, cancelado e inventado respondem igual (CONTA-04). */
export function linkInvalid(): AppError {
  return new AppError(410, 'LINK_INVALID', MESSAGES.linkInvalid)
}

/**
 * Cria a conta já confirmada, porque só chega aqui quem abriu um link recebido no e-mail. Nulo se
 * o e-mail já tem conta. Os outros cadastros pendentes dele deixam de valer (MEMB-02).
 */
export async function insertAccount(
  tx: Pick<AppDatabase, 'execute' | 'insert' | 'delete'>,
  account: { name: string; email: string; passwordHash: string },
) {
  await lockEmail(tx, account.email)
  const [user] = await tx
    .insert(users)
    .values(account)
    .onConflictDoNothing()
    .returning()
  if (!user) return null
  await tx
    .delete(signupRequests)
    .where(sameEmail(signupRequests.email, account.email))
  return user
}

/**
 * Um cadastro por vez para o mesmo e-mail, até o fim da transação. Dois links diferentes da mesma
 * pessoa, abertos juntos, esperariam um pelo outro: cada um gasta o seu e apaga o do outro.
 */
export async function lockEmail(
  tx: Pick<AppDatabase, 'execute'>,
  email: string,
): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`account:${email.toLowerCase()}`}))`,
  )
}

export function sameEmail(
  column: typeof users.email | typeof signupRequests.email,
  email: string,
) {
  return eq(sql`lower(${column})`, email.toLowerCase())
}

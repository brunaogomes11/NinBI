import { eq } from 'drizzle-orm'
import type { AppDatabase } from '../database/database.module'
import { passwordResets } from '../database/schema'

/** Trocada a senha, os links já enviados não podem trocá-la de novo. */
export async function discardPasswordResets(
  tx: Pick<AppDatabase, 'delete'>,
  userId: string,
): Promise<void> {
  await tx.delete(passwordResets).where(eq(passwordResets.userId, userId))
}

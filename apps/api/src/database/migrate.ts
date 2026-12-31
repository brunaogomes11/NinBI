import { resolve } from 'node:path'
import { sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { CREATE_APP_ROLE, GRANT_APP_ROLE } from './app-role'

/** Pasta das migrações SQL; igual a partir de `src/` e de `dist/`. */
export const MIGRATIONS_FOLDER = resolve(__dirname, '..', '..', 'drizzle')

/** O papel vem antes: se o usuário do banco não puder criá-lo, nada foi migrado (MIG-05). */
export async function runMigrations(
  db: NodePgDatabase<Record<string, unknown>>,
): Promise<void> {
  await db.execute(sql.raw(CREATE_APP_ROLE))
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER })
  for (const grant of GRANT_APP_ROLE) await db.execute(sql.raw(grant))
}

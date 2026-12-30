import { Global, Module } from '@nestjs/common'
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import { Pool } from 'pg'
import { loadEnv } from '../config/env'
import { attachPoolErrorLogger } from './pool-error-logger'
import * as schema from './schema'
import { TenantPool } from './tenant-pool'

export type AppDatabase =
  | NodePgDatabase<typeof schema>
  | PgliteDatabase<typeof schema>

/**
 * Banco da organização em curso (ver `TenantPool`): o PostgreSQL só mostra e só grava linhas
 * dela. É o acesso normal de todo serviço.
 */
export const DB = Symbol('DB')

/**
 * Banco sem o filtro de organização. Só para o que acontece antes de haver uma, como login,
 * sessão e tokens OAuth; `test/database/system-db.spec.ts` tem a lista de quem pode usar.
 */
export const SYSTEM_DB = Symbol('SYSTEM_DB')

type PooledDatabase = NodePgDatabase<typeof schema> & { $client: Pool }

/** O mesmo pool de conexões, preso à organização da operação em curso. */
export function tenantDatabase(pool: Pool): AppDatabase {
  return drizzle(new TenantPool(pool) as unknown as Pool, { schema })
}

@Global()
@Module({
  providers: [
    {
      provide: SYSTEM_DB,
      useFactory: (): PooledDatabase => {
        const pool = new Pool({ connectionString: loadEnv().DATABASE_URL })
        attachPoolErrorLogger(pool)
        return drizzle(pool, { schema })
      },
    },
    {
      provide: DB,
      inject: [SYSTEM_DB],
      useFactory: (system: PooledDatabase): AppDatabase =>
        tenantDatabase(system.$client),
    },
  ],
  exports: [DB, SYSTEM_DB],
})
export class DatabaseModule {}

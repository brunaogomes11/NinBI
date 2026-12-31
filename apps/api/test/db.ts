import {
  PGlite,
  type QueryOptions,
  type Transaction,
} from '@electric-sql/pglite'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { CREATE_APP_ROLE, GRANT_APP_ROLE } from '../src/database/app-role'
import type { AppDatabase } from '../src/database/database.module'
import { MIGRATIONS_FOLDER } from '../src/database/migrate'
import * as schema from '../src/database/schema'
import {
  currentOrganizationId,
  enterOrganization,
  openTenantScope,
  tenantPrelude,
} from '../src/database/tenant-context'

/** Organização em que as fábricas gravam e em que rodam os serviços chamados sem HTTP. */
export const TEST_ORGANIZATION_ID = '00000000-0000-4000-8000-000000000001'
export const TEST_ORGANIZATION = {
  id: TEST_ORGANIZATION_ID,
  name: 'Organização de teste',
  slug: 'organizacao-de-teste',
}

/**
 * O `TenantPool` para o PGlite, que não tem pool. Fora de uma requisição vale a organização de
 * teste; dentro dela, só a que o app definir: esquecer de defini-la continua dando zero linhas.
 */
class TenantPglite {
  constructor(private readonly client: PGlite) {}

  query(text: string, params?: unknown[], options?: QueryOptions) {
    return this.transaction((tx) => tx.query(text, params, options))
  }

  transaction<T>(run: (tx: Transaction) => Promise<T>) {
    const current = currentOrganizationId()
    const organizationId =
      current === undefined ? TEST_ORGANIZATION_ID : current
    return this.client.transaction(async (tx) => {
      await tx.exec(tenantPrelude(organizationId))
      return run(tx)
    })
  }
}

export function tenantTestDb(client: PGlite): AppDatabase {
  return drizzle(new TenantPglite(client) as unknown as PGlite, { schema })
}

/**
 * `db` é o banco sem filtro, para preparar e conferir; grava na organização de teste.
 * `tenantDb` é o que o app usa.
 */
export async function createTestDb() {
  const client = new PGlite()
  const db = drizzle(client, { schema })
  await client.exec(CREATE_APP_ROLE)
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER })
  for (const grant of GRANT_APP_ROLE) await client.exec(grant)
  await db.insert(schema.organizations).values(TEST_ORGANIZATION)
  await useOrganization(db, TEST_ORGANIZATION_ID)
  return { db, tenantDb: tenantTestDb(client), client }
}

/**
 * Roda como uma requisição da organização dada; `null` é a que ainda não tem nenhuma. Espera
 * aqui dentro porque a consulta do drizzle só executa no `await`.
 */
export function inOrganization<T>(
  organizationId: string | null,
  run: () => T,
): Promise<Awaited<T>> {
  return openTenantScope(async (): Promise<Awaited<T>> => {
    if (organizationId) enterOrganization(organizationId)
    return await run()
  })
}

/** Troca a organização em que `db` grava daqui em diante. */
export async function useOrganization(db: AppDatabase, organizationId: string) {
  await db.execute(
    sql`select set_config('app.organization_id', ${organizationId}, false)`,
  )
}

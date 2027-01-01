import { randomBytes } from 'node:crypto'
import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import request from 'supertest'
import { ACCOUNT_CONFIG } from '../src/accounts/account-config'
import { configureApp } from '../src/app.factory'
import { AppModule } from '../src/app.module'
import { DB, SYSTEM_DB, tenantDatabase } from '../src/database/database.module'
import { runMigrations } from '../src/database/migrate'
import * as schema from '../src/database/schema'
import { Mailer } from '../src/mail/mailer'
import { NEO4J_GATEWAY } from '../src/neo4j/neo4j.gateway'
import { TEST_ORGANIZATION_ID } from '../test/db'
import { FakeMailer } from '../test/fakes/fake-mailer'
import { FakeNeo4jGateway } from '../test/fakes/fake-neo4j.gateway'
import { TEST_ACCOUNTS } from '../test/harness'
import { useTestOrganization } from '../test/support/default-organization'

export const ADMIN_URL =
  process.env.NINBI_INT_DATABASE_URL ??
  'postgres://ninbi:ninbi@localhost:55432/postgres'

export function ignoreTerminated(error: Error & { code?: string }) {
  if (error.code !== '57P01') throw error
}

/**
 * App Nest contra o PostgreSQL real do compose de dev, num banco
 * `ninbi_test_<aleatório>` criado aqui e apagado em `close()`.
 */
export async function createIntApp(
  options: {
    /** Usa o gateway real do Neo4j (o de dev do compose) no lugar do falso. */
    realNeo4j?: boolean
    overrides?: { provide: unknown; useValue: unknown }[]
  } = {},
) {
  const databaseName = `ninbi_test_${randomBytes(6).toString('hex')}`
  const admin = new Pool({ connectionString: ADMIN_URL, max: 1 })
  await admin.query(`CREATE DATABASE ${databaseName}`)

  // O DROP ... WITH (FORCE) derruba backends ociosos; sem listener o `error`
  // do pool (57P01) vira exceção não tratada e falha a suíte.
  admin.on('error', ignoreTerminated)
  const pool = new Pool({
    connectionString: ADMIN_URL.replace(/\/postgres$/, `/${databaseName}`),
    // Organização em que os testes gravam direto; o app define a dele a cada operação.
    options: `-c app.organization_id=${TEST_ORGANIZATION_ID}`,
    min: 4,
    max: 10,
  })
  pool.on('error', ignoreTerminated)
  const db = drizzle(pool, { schema })
  await runMigrations(db)
  await db.insert(schema.organizations).values({
    id: TEST_ORGANIZATION_ID,
    name: 'Organização de teste',
    slug: 'organizacao-de-teste',
  })

  const neo4j = new FakeNeo4jGateway()
  const mailer = new FakeMailer()
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DB)
    .useValue(tenantDatabase(pool))
    .overrideProvider(SYSTEM_DB)
    .useValue(db)
    .overrideProvider(Mailer)
    .useValue(mailer)
    .overrideProvider(ACCOUNT_CONFIG)
    .useValue(TEST_ACCOUNTS)
  if (!options.realNeo4j) {
    builder = builder.overrideProvider(NEO4J_GATEWAY).useValue(neo4j)
  }
  for (const { provide, useValue } of options.overrides ?? []) {
    builder = builder.overrideProvider(provide).useValue(useValue)
  }
  const moduleRef = await builder.compile()
  const app: INestApplication = moduleRef.createNestApplication()
  useTestOrganization(app)
  configureApp(app)
  await app.init()

  return {
    app,
    db,
    pool,
    /** Neo4j falso: o PostgreSQL é real, o Neo4j do usuário não. */
    neo4j,
    mailer,
    http: request.agent(app.getHttpServer()),
    /** Cliente sem cookie, para envios simultâneos independentes. */
    anonymous: () => request(app.getHttpServer()),
    close: async () => {
      await app.close()
      await pool.end()
      await admin.query(`DROP DATABASE IF EXISTS ${databaseName} WITH (FORCE)`)
      await admin.end()
    },
  }
}

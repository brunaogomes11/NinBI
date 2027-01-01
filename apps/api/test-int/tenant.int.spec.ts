import { randomBytes } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ROLE_NOT_ALLOWED } from '../src/database/app-role'
import { tenantDatabase } from '../src/database/database.module'
import { runMigrations } from '../src/database/migrate'
import { teams } from '../src/database/schema'
import { inOrganization, TEST_ORGANIZATION_ID } from '../test/db'
import { seedOrganization } from '../test/support/organization-seed'
import { ADMIN_URL, createIntApp, ignoreTerminated } from './harness'

const crypto = { encrypt: (value: string) => value }

describe('isolamento no PostgreSQL real, com o superusuário do compose', () => {
  let test: Awaited<ReturnType<typeof createIntApp>>
  let b: Awaited<ReturnType<typeof seedOrganization>>
  /** Uma conexão só: toda consulta reaproveita a que a anterior usou. */
  let pool: Pool
  let db: ReturnType<typeof tenantDatabase>

  beforeAll(async () => {
    test = await createIntApp()
    pool = new Pool({
      connectionString: test.pool.options.connectionString,
      max: 1,
    })
    db = tenantDatabase(pool)
    // `set_config` de sessão precisa da mesma conexão do começo ao fim.
    const seeding = new Pool({
      connectionString: test.pool.options.connectionString,
      max: 1,
    })
    b = await seedOrganization(
      drizzle(seeding) as unknown as typeof test.db,
      crypto,
      'org-b',
    )
    await seeding.end()
  })
  afterAll(async () => {
    await pool.end()
    await test.close()
  })

  const read = (organizationId: string | null) =>
    inOrganization(organizationId, () => db.select().from(teams))

  it('ORG-03 ORG-04 conexão nova ou reaproveitada só vê a organização em curso', async () => {
    expect(await read(null)).toEqual([])
    expect(await read(b.organizationId)).toHaveLength(1)
    // A variável volta como texto vazio na mesma conexão: zero linhas, sem erro.
    expect(await read(null)).toEqual([])
    expect(await read(TEST_ORGANIZATION_ID)).toEqual([])
    expect(await read(b.organizationId)).toHaveLength(1)
    // Fora de qualquer escopo também não aparece nada.
    expect(await db.select().from(teams)).toEqual([])
  })

  it('ORG-04 erro na consulta ou na transação não prende a organização nem a conexão', async () => {
    const intruder = { name: 'X', organizationId: TEST_ORGANIZATION_ID }
    await expect(
      inOrganization(b.organizationId, () => db.insert(teams).values(intruder)),
    ).rejects.toMatchObject({
      cause: { message: expect.stringContaining('row-level security') },
    })
    await expect(
      inOrganization(b.organizationId, () =>
        db.transaction(async (tx) => {
          await tx.insert(teams).values({ name: 'Desfeita' })
          throw new Error('desiste')
        }),
      ),
    ).rejects.toThrow('desiste')
    expect(await read(null)).toEqual([])
    expect(await read(b.organizationId)).toHaveLength(1)
    const { rows } = await pool.query(
      `select current_user = session_user as same, current_setting('app.organization_id', true) as org`,
    )
    expect(rows).toEqual([{ same: true, org: '' }])
  })

  it.each([
    [
      'consulta avulsa',
      async () => {
        await db.execute(sql`select pg_sleep(20)`)
      },
    ],
    [
      'transação',
      () =>
        db.transaction(async (tx) => {
          await tx.execute(sql`select pg_sleep(20)`)
        }),
    ],
  ])(
    'ORG-04 conexão derrubada no meio de uma %s rejeita só ela: a API segue de pé',
    async (_name, sleep) => {
      const interrupted = inOrganization(b.organizationId, sleep).then(
        () => 'terminou',
        () => 'rejeitada',
      )
      await expect
        .poll(async () => {
          const { rowCount } = await test.pool.query(
            `select pg_terminate_backend(pid) from pg_stat_activity
             where datname = current_database() and state = 'active'
               and query like '%pg_sleep(20)%' and pid <> pg_backend_pid()`,
          )
          return rowCount
        })
        .toBe(1)
      expect(await interrupted).toBe('rejeitada')
      // O pool tem uma conexão só: se a derrubada voltasse para ele, esta falharia.
      expect(await read(b.organizationId)).toHaveLength(1)
    },
  )

  it('ORG-03 requisições simultâneas de organizações diferentes não se misturam', async () => {
    const shared = tenantDatabase(test.pool)
    const counts = await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        inOrganization(i % 2 ? b.organizationId : TEST_ORGANIZATION_ID, () =>
          i % 4 < 2
            ? shared.select().from(teams)
            : shared.transaction((tx) => tx.select().from(teams)),
        ),
      ),
    )
    expect(counts.map((rows) => rows.length)).toEqual(
      counts.map((_, i) => (i % 2 ? 1 : 0)),
    )
  })
})

describe('papel do banco', () => {
  const suffix = randomBytes(6).toString('hex')
  const user = `ninbi_limitado_${suffix}`
  const database = `ninbi_test_${suffix}`
  const admin = new Pool({ connectionString: ADMIN_URL, max: 1 })

  afterAll(async () => {
    await admin.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`)
    await admin.query(`DROP ROLE IF EXISTS ${user}`)
    await admin.end()
  })

  it('MIG-05 usuário do banco sem permissão falha com o que fazer, antes de migrar; com ela, isola', async () => {
    await admin.query(
      `CREATE ROLE ${user} LOGIN PASSWORD 'x' NOSUPERUSER NOCREATEROLE`,
    )
    await admin.query(`CREATE DATABASE ${database} OWNER ${user}`)
    const url = new URL(ADMIN_URL)
    url.username = user
    url.password = 'x'
    url.pathname = `/${database}`
    const pool = new Pool({ connectionString: url.toString(), max: 2 })
    // O DROP ... WITH (FORCE) do fim pode chegar antes de a conexão fechar.
    pool.on('error', ignoreTerminated)
    try {
      const db = drizzle(pool)
      // O papel já existe no servidor, mas este usuário não pode assumi-lo.
      await expect(runMigrations(db)).rejects.toMatchObject({
        cause: { message: ROLE_NOT_ALLOWED },
      })
      const { rows } = await pool.query(
        `select 1 from information_schema.tables where table_schema = 'public'`,
      )
      expect(rows).toEqual([])

      await admin.query(`GRANT ninbi_app TO ${user}`)
      await runMigrations(db)
      // Repetir na próxima partida não muda nada.
      await runMigrations(db)
      const seeding = new Pool({ connectionString: url.toString(), max: 1 })
      const b = await seedOrganization(
        drizzle(seeding) as never,
        crypto,
        'org-b',
      ).finally(() => seeding.end())
      const tenant = tenantDatabase(pool)
      expect(
        await inOrganization(b.organizationId, () =>
          tenant.select().from(teams),
        ),
      ).toHaveLength(1)
      expect(
        await inOrganization(null, () => tenant.select().from(teams)),
      ).toEqual([])
    } finally {
      await pool.end()
    }
  })
})

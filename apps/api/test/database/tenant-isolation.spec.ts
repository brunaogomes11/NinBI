import { randomUUID } from 'node:crypto'
import { eq, getTableName, sql } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as schema from '../../src/database/schema'
import { createTestDb, inOrganization, TEST_ORGANIZATION_ID } from '../db'
import { createConnection, createUser } from '../factories'
import { seedOrganization } from '../support/organization-seed'

const crypto = { encrypt: (value: string) => `cifrado:${value}` }

/** Tabelas sem organização, com o motivo. Tabela nova fora daqui precisa do isolamento. */
const GLOBAL_TABLES: Record<string, string> = {
  login_throttle: 'tentativas de login, antes de haver organização',
  oauth_clients: 'aplicativo registrado, sem dono',
  oauth_codes: 'só o SYSTEM_DB lê, pelo hash',
  oauth_tokens: 'só o SYSTEM_DB lê, pelo hash',
  organizations: 'a própria organização',
  password_resets: 'da pessoa; só o SYSTEM_DB lê',
  sessions: 'da pessoa; só o SYSTEM_DB lê',
  signup_requests: 'cadastro ainda sem organização; só o SYSTEM_DB lê',
  users: 'da pessoa; filtrada pela participação',
}

const ORGANIZATION_TABLES = [
  schema.assistantMessages,
  schema.connectionSchemas,
  schema.connections,
  schema.dashboardShares,
  schema.dashboards,
  schema.dashboardTabs,
  schema.invitations,
  schema.llmSettings,
  schema.mcpConnections,
  schema.memberships,
  schema.oauthGrants,
  schema.schemaExampleOptOuts,
  schema.sidebarLayouts,
  schema.teamMembers,
  schema.teams,
  schema.widgets,
] as const

let ctx: Awaited<ReturnType<typeof createTestDb>>
let b: Awaited<ReturnType<typeof seedOrganization>>

beforeAll(async () => {
  ctx = await createTestDb()
  b = await seedOrganization(ctx.db, crypto, 'org-b')
})
afterAll(() => ctx.client.close())

const inA = <T>(run: () => T) => inOrganization(TEST_ORGANIZATION_ID, run)
const inB = <T>(run: () => T) => inOrganization(b.organizationId, run)
const rowsOf = (table: PgTable) => ctx.tenantDb.select().from(table as never)

describe('isolamento no banco', () => {
  it('ORG-01 ORG-03 toda tabela do banco é da organização, com RLS, ou está na lista de exceções', async () => {
    const { rows } = await ctx.db.execute<{ name: string; rls: boolean }>(
      sql`select relname as name, relrowsecurity as rls from pg_class
          where relkind = 'r' and relnamespace = 'public'::regnamespace`,
    )
    const isolated = ORGANIZATION_TABLES.map((table) => getTableName(table))
    expect(rows.map((row) => row.name).sort()).toEqual(
      [...isolated, ...Object.keys(GLOBAL_TABLES)].sort(),
    )
    const unprotected = rows
      .filter((row) => isolated.includes(row.name as never) && !row.rls)
      .map((row) => row.name)
    expect(unprotected).toEqual([])
  })

  it.each(ORGANIZATION_TABLES.map((t) => [getTableName(t), t] as const))(
    'ORG-03 ORG-04 %s: a dona vê a linha; outra organização e nenhuma organização veem zero',
    async (_name, table) => {
      expect((await inB(() => rowsOf(table))).length).toBeGreaterThan(0)
      expect(await inA(() => rowsOf(table))).toEqual([])
      expect(await inOrganization(null, () => rowsOf(table))).toEqual([])
    },
  )

  it.each(ORGANIZATION_TABLES.map((t) => [getTableName(t), t] as const))(
    'ORG-03 %s: outra organização não altera nem apaga',
    async (_name, table) => {
      const before = await inB(() => rowsOf(table))
      await inA(() => ctx.tenantDb.delete(table))
      expect(await inB(() => rowsOf(table))).toEqual(before)
    },
  )

  it('ORG-03 gravar numa organização que não é a atual é recusado', async () => {
    const row = { name: 'Intrusa', organizationId: b.organizationId }
    await expect(
      inA(() => ctx.tenantDb.insert(schema.teams).values(row)),
    ).rejects.toMatchObject({
      cause: { message: expect.stringContaining('row-level security') },
    })
    await expect(
      inOrganization(null, () =>
        ctx.tenantDb.insert(schema.teams).values({ name: 'Sem dona' }),
      ),
    ).rejects.toThrow()
  })

  it('ORG-03 a conta de quem não é membro não aparece nem muda', async () => {
    const own = await createUser(ctx.db, { email: 'membro-a@x.com' })
    const seen = await inA(() => rowsOf(schema.users))
    expect((seen as { id: string }[]).map((user) => user.id)).toEqual([own.id])
    // Nem a do próprio membro: nome, e-mail e senha são da pessoa (MEMB-06).
    await expect(
      inA(() => ctx.tenantDb.update(schema.users).set({ name: 'Trocado' })),
    ).rejects.toThrow()
    const [foreign] = await ctx.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, b.admin.id))
    expect(foreign?.name).toBe('org-b admin')
  })

  it('ORG-03 sessões, tokens e códigos ficam fora do alcance do papel restrito', async () => {
    for (const table of [
      schema.sessions,
      schema.oauthTokens,
      schema.oauthCodes,
      schema.loginThrottle,
    ]) {
      await expect(inB(() => rowsOf(table))).rejects.toMatchObject({
        cause: { message: expect.stringContaining('permission denied') },
      })
    }
  })

  it('ORG-05 referências entre organizações são recusadas até sem o RLS', async () => {
    const owner = await createUser(ctx.db, { email: 'dono-a@x.com' })
    const [team] = await ctx.db
      .insert(schema.teams)
      .values({ name: 'Equipe A' })
      .returning()
    const [dashboard] = await ctx.db
      .insert(schema.dashboards)
      .values({ name: 'Painel A', ownerId: owner.id })
      .returning()
    const tabId = randomUUID()
    await ctx.db.insert(schema.dashboardTabs).values({
      id: tabId,
      dashboardId: dashboard?.id as string,
      name: 'Aba',
      position: 0,
    })
    const share = {
      dashboardId: dashboard?.id as string,
      permission: 'view' as const,
      createdBy: owner.id,
    }
    const refused = [
      ctx.db
        .update(schema.dashboards)
        .set({ connectionId: b.ids.connection })
        .where(eq(schema.dashboards.id, dashboard?.id as string)),
      ctx.db
        .insert(schema.dashboards)
        .values({ name: 'Dono de fora', ownerId: b.admin.id }),
      ctx.db.insert(schema.dashboardShares).values({
        ...share,
        recipientType: 'USER',
        userId: b.member.id,
        recipientKey: 'user',
      }),
      ctx.db.insert(schema.dashboardShares).values({
        ...share,
        recipientType: 'TEAM',
        teamId: b.ids.team,
        recipientKey: 'team',
      }),
      ctx.db
        .insert(schema.teamMembers)
        .values({ teamId: team?.id as string, userId: b.member.id }),
      ctx.db.insert(schema.widgets).values({
        id: randomUUID(),
        dashboardId: dashboard?.id as string,
        tabId,
        title: 'Widget',
        mcpConnectionId: b.ids.mcpConnection,
        x: 0,
        y: 0,
        w: 2,
        h: 2,
      }),
    ]
    for (const result of await Promise.allSettled(refused)) {
      expect(result).toMatchObject({
        status: 'rejected',
        reason: {
          cause: { message: expect.stringContaining('foreign key constraint') },
        },
      })
    }
  })

  it('ORG-06 o nome de conexão e de equipe só é único dentro da organização', async () => {
    const taken = { name: 'org-b conexao' }
    await createConnection(ctx.db, crypto as never, taken)
    await expect(
      createConnection(ctx.db, crypto as never, { name: 'ORG-B Conexao' }),
    ).rejects.toThrow()
    await ctx.db.insert(schema.teams).values({ name: 'org-b equipe' })
    await expect(
      ctx.db.insert(schema.teams).values({ name: 'ORG-B Equipe' }),
    ).rejects.toThrow()
  })
})

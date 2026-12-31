import { sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { users } from '../../src/database/schema'
import { createTestDb } from '../db'

const baseUser = {
  name: 'Ana',
  passwordHash: 'hash',
} as const

describe('schema do banco', () => {
  it('USR-13 migrações aplicam e criam as tabelas da fundação, das conexões e dos dashboards', async () => {
    const { db, client } = await createTestDb()
    const rows = await db.execute<{ table_name: string }>(
      sql`select table_name from information_schema.tables where table_schema = 'public' order by table_name`,
    )
    const names = rows.rows
      .map((row) => row.table_name)
      .filter((name) => !name.startsWith('__'))
    expect(names).toEqual([
      'assistant_messages',
      'connection_schemas',
      'connections',
      'dashboard_shares',
      'dashboard_tabs',
      'dashboards',
      'invitations',
      'llm_settings',
      'login_throttle',
      'mcp_connections',
      'memberships',
      'oauth_clients',
      'oauth_codes',
      'oauth_grants',
      'oauth_tokens',
      'organizations',
      'password_resets',
      'schema_example_opt_outs',
      'sessions',
      'sidebar_layouts',
      'signup_requests',
      'team_members',
      'teams',
      'users',
      'widgets',
    ])
    await client.close()
  })

  it('USR-05 índice lower(email) recusa Ana@x.com depois de ana@x.com', async () => {
    const { db, client } = await createTestDb()
    await db.insert(users).values({ ...baseUser, email: 'ana@x.com' })
    await expect(
      db.insert(users).values({ ...baseUser, email: 'Ana@x.com' }),
    ).rejects.toThrow()
    const all = await db.select().from(users)
    expect(all).toHaveLength(1)
    expect(all[0]?.email).toBe('ana@x.com')
    await client.close()
  })

  it('USR-13 e-mails diferentes convivem e a senha não nasce provisória', async () => {
    const { db, client } = await createTestDb()
    await db.insert(users).values({ ...baseUser, email: 'ana@x.com' })
    await db.insert(users).values({ ...baseUser, email: 'bruno@x.com' })
    const all = await db.select().from(users)
    expect(all.map((u) => u.mustChangePassword)).toEqual([false, false])
    await client.close()
  })
})

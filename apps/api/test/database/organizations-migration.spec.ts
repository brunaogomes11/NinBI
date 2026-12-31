import { afterEach, describe, expect, it } from 'vitest'
import { memberships, organizations } from '../../src/database/schema'
import { createDbBefore } from './legacy-db'

const TAG = '0013_organizacoes'
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

/** Uma instalação de antes das organizações, com uma linha de cada tipo. */
const LEGACY = `
insert into users (id, name, email, password_hash, role, status) values
  ('${id(1)}', 'Ana', 'ana@x.com', 'h', 'ADMIN', 'ACTIVE'),
  ('${id(2)}', 'Bia', 'bia@x.com', 'h', 'EDITOR', 'DISABLED'),
  ('${id(3)}', 'Caio', 'caio@x.com', '', 'VIEWER', 'PENDING');
insert into sessions (token_hash, user_id, created_at, last_used_at) values ('s', '${id(1)}', now(), now());
insert into connections (id, name, uri, username, password_encrypted) values ('${id(10)}', 'Vendas', 'neo4j://h', 'u', 'p');
insert into connection_schemas values ('${id(10)}', now(), '{}');
insert into schema_example_opt_outs values ('${id(10)}', 'LABEL', 'Pessoa', 'cpf');
insert into mcp_connections (id, name, endpoint) values ('${id(11)}', 'MCP', 'https://m');
insert into dashboards (id, name, owner_id, connection_id) values ('${id(20)}', 'Painel', '${id(2)}', '${id(10)}');
insert into dashboard_tabs values ('${id(21)}', '${id(20)}', 'Aba', 0);
insert into widgets (id, dashboard_id, tab_id, title, cypher, mcp_connection_id, x, y, w, h) values
  ('${id(22)}', '${id(20)}', '${id(21)}', 'W', 'RETURN 1', null, 0, 0, 2, 2),
  ('${id(23)}', '${id(20)}', '${id(21)}', 'M', null, '${id(11)}', 2, 0, 2, 2);
insert into teams (id, name) values ('${id(30)}', 'Comercial');
insert into team_members values ('${id(30)}', '${id(3)}');
insert into dashboard_shares (dashboard_id, recipient_type, user_id, team_id, recipient_key, permission, created_by) values
  ('${id(20)}', 'USER', '${id(3)}', null, 'user:c', 'view', '${id(2)}'),
  ('${id(20)}', 'TEAM', null, '${id(30)}', 'team:c', 'view', '${id(1)}'),
  ('${id(20)}', 'EVERYONE', null, null, 'everyone', 'view', '${id(1)}');
insert into llm_settings (id, provider, model, updated_by, updated_at) values (1, 'OPENAI', 'm', '${id(1)}', now());
insert into sidebar_layouts values ('${id(1)}', '{"items":[]}', now());
insert into assistant_messages (dashboard_id, user_id, role, text, created_at) values ('${id(20)}', '${id(2)}', 'USER', 'oi', now());
insert into oauth_clients (id, kind, name, redirect_uris, created_at) values ('c', 'DYNAMIC', 'App', '[]', now());
insert into oauth_grants (id, user_id, client_id, created_at) values ('${id(40)}', '${id(1)}', 'c', now());
insert into oauth_tokens (token_hash, grant_id, kind, resource, expires_at, created_at) values ('t', '${id(40)}', 'ACCESS', 'r', now(), now());
`

const TABLES = [
  'assistant_messages',
  'connection_schemas',
  'connections',
  'dashboard_shares',
  'dashboard_tabs',
  'dashboards',
  'llm_settings',
  'mcp_connections',
  'oauth_grants',
  'schema_example_opt_outs',
  'sidebar_layouts',
  'team_members',
  'teams',
  'widgets',
]
const GLOBAL = ['users', 'sessions', 'oauth_tokens', 'oauth_clients']

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
})

describe('migração para organizações', () => {
  it('MIG-01 MIG-02 instalação com dados vira "Minha organização", sem perder nenhuma linha', async () => {
    const { db, client, migrateAll } = await createDbBefore(TAG)
    close = () => client.close()
    await client.exec(LEGACY)
    const dump = async (table: string) =>
      (await client.query(`select * from ${table}`)).rows as Record<
        string,
        unknown
      >[]
    const before = new Map<string, Record<string, unknown>[]>()
    for (const table of [...TABLES, ...GLOBAL]) {
      before.set(table, await dump(table))
      expect(before.get(table)?.length, table).toBeGreaterThan(0)
    }

    await migrateAll()

    const [organization, ...others] = await db.select().from(organizations)
    expect(others).toEqual([])
    expect(organization).toMatchObject({
      name: 'Minha organização',
      slug: 'minha-organizacao',
    })
    const members = await db
      .select({
        userId: memberships.userId,
        role: memberships.role,
        status: memberships.status,
      })
      .from(memberships)
      .orderBy(memberships.userId)
    expect(members).toEqual([
      { userId: id(1), role: 'ADMIN', status: 'ACTIVE' },
      { userId: id(2), role: 'EDITOR', status: 'DISABLED' },
      { userId: id(3), role: 'VIEWER', status: 'PENDING' },
    ])
    // Cada linha continua igual, só com a organização a mais.
    const sorted = (rows: Record<string, unknown>[]) =>
      rows.map((row) => JSON.stringify(row, Object.keys(row).sort())).sort()
    for (const table of TABLES) {
      const old = before.get(table) ?? []
      const expected = old.map(({ id: rowId, ...row }) => ({
        ...row,
        // `llm_settings` trocou a chave `id = 1` pela organização.
        ...(rowId === undefined || table === 'llm_settings'
          ? {}
          : { id: rowId }),
        organization_id: organization?.id,
      }))
      expect(sorted(await dump(table)), table).toEqual(sorted(expected))
    }
    for (const table of GLOBAL) {
      const old = (before.get(table) ?? []).map((row) => {
        if (table !== 'users') return row
        const { role: _role, status: _status, ...rest } = row
        return rest
      })
      expect(sorted(await dump(table)), table).toEqual(sorted(old))
    }
  })

  it('MIG-01 instalação nova não ganha organização: ela nasce no primeiro acesso', async () => {
    const { db, client, migrateAll } = await createDbBefore(TAG)
    close = () => client.close()
    await migrateAll()
    expect(await db.select().from(organizations)).toEqual([])
  })

  it('MIG-05 se a migração falha, o banco fica como estava', async () => {
    const { client, migrateAll } = await createDbBefore(TAG)
    close = () => client.close()
    await client.exec(LEGACY)
    // Um objeto com o nome de um índice do fim da migração a faz parar no meio.
    await client.exec('create table dashboards_organization_id_idx (x int)')
    await expect(migrateAll()).rejects.toThrow()
    const { rows } = await client.query<{ role: string }>(
      'select role from users order by id',
    )
    expect(rows.map((row) => row.role)).toEqual(['ADMIN', 'EDITOR', 'VIEWER'])
    const left = await client.query(
      `select 1 from information_schema.tables where table_name in ('organizations', 'memberships')`,
    )
    expect(left.rows).toEqual([])
  })
})

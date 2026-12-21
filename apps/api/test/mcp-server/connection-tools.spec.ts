import type { Client } from '@modelcontextprotocol/client'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CryptoService } from '../../src/crypto/crypto.service'
import { connections } from '../../src/database/schema'
import { SchemaQueryService } from '../../src/schema/schema-query.service'
import { SchemaRefreshService } from '../../src/schema/schema-refresh.service'
import { POSTGRES_DIALECT } from '../../src/sources/dialects'
import { SourceGatewayError } from '../../src/sources/source'
import { createConnection } from '../factories'
import { programSqlSchema } from '../fakes/sql-schema-fixture'
import {
  connectMcp,
  createOAuthApp,
  tokensFor,
  toolJson,
} from '../oauth/oauth-support'

const SECRET = 'senha-super-secreta-do-banco-42'

const pgInput = {
  type: 'POSTGRES',
  name: 'Vendas PG',
  host: 'pg.exemplo',
  port: 5432,
  database: 'vendas',
  username: 'leitor',
  password: SECRET,
}

describe('ferramentas de conexão', () => {
  let ctx: Awaited<ReturnType<typeof createOAuthApp>>
  let admin: Client
  let editor: Client
  let viewer: Client
  const results: unknown[] = []
  const call = async (
    client: Client,
    name: string,
    args: Record<string, unknown> = {},
  ) => {
    const result = await client.callTool({ name, arguments: args })
    results.push(result)
    return result
  }

  beforeAll(async () => {
    ctx = await createOAuthApp()
    programSqlSchema(ctx.sql.POSTGRES, POSTGRES_DIALECT, [
      {
        schema: 'public',
        name: 'pedidos',
        columns: [
          ['id', 'integer'],
          ['valor', 'numeric'],
          ['cliente_email', 'text'],
        ],
        rows: [{ id: 1, valor: 10.5, cliente_email: 'ana@segredo.com' }],
      },
    ])
    admin = await connectMcp(
      ctx.resource,
      (await tokensFor(ctx, 'ADMIN')).accessToken,
    )
    editor = await connectMcp(
      ctx.resource,
      (await tokensFor(ctx, 'EDITOR')).accessToken,
    )
    viewer = await connectMcp(
      ctx.resource,
      (await tokensFor(ctx, 'VIEWER')).accessToken,
    )
  })
  afterAll(async () => {
    await Promise.all([admin.close(), editor.close(), viewer.close()])
    await ctx.close()
  })

  it('MCPS-15 a descrição de create_connection avisa que a senha passa pelo cliente MCP', async () => {
    const tools = (await admin.listTools()).tools
    const create = tools.find((tool) => tool.name === 'create_connection')
    expect(create?.description).toContain(
      'a senha informada aqui passa pelo seu cliente MCP e pela IA dele',
    )
    expect(
      tools.find((tool) => tool.name === 'test_connection')?.description,
    ).toContain('passa pelo seu cliente MCP')
  })

  it('MCPS-11 teste falho não grava a conexão', async () => {
    ctx.sql.POSTGRES.whenVerify(new SourceGatewayError('connect ECONNREFUSED'))
    const result = await call(admin, 'create_connection', {
      ...pgInput,
      name: 'Fora do ar',
    })
    expect(result.isError).toBe(true)
    expect(toolJson(result).code).toBe('SOURCE_UNAVAILABLE')
    const rows = await ctx.db
      .select()
      .from(connections)
      .where(eq(connections.name, 'Fora do ar'))
    expect(rows).toEqual([])
    const tested = await call(admin, 'test_connection', pgInput)
    expect(tested.isError).toBe(true)
    ctx.sql.POSTGRES.whenVerify('ok')
  })

  it('MCPS-09 MCPS-10 MCPS-14 o Admin cria uma conexão, o schema fica pronto, a IA o lê e a lista não traz senha', async () => {
    expect(toolJson(await call(admin, 'test_connection', pgInput))).toEqual({
      ok: true,
    })
    const created = toolJson(
      await call(admin, 'create_connection', pgInput),
    ) as {
      connection: { id: string; name: string; type: string; language: string }
    }
    expect(created.connection).toMatchObject({
      name: 'Vendas PG',
      type: 'POSTGRES',
      language: 'SQL',
    })
    const [row] = await ctx.db
      .select()
      .from(connections)
      .where(eq(connections.id, created.connection.id))
    expect(row?.passwordEncrypted).not.toContain(SECRET)
    expect(
      ctx.app.get(CryptoService).decrypt(row?.passwordEncrypted as string),
    ).toBe(SECRET)

    await ctx.app.get(SchemaRefreshService).whenSettled(created.connection.id)
    const schema = toolJson(
      await call(editor, 'get_connection_schema', {
        connectionId: created.connection.id,
      }),
    ) as {
      status: string
      schema: {
        tables: {
          name: string
          columns: { name: string; example: string | null }[]
        }[]
      }
    }
    expect(schema.status).toBe('READY')
    expect(schema.schema.tables.map((table) => table.name)).toEqual([
      'public.pedidos',
    ])
    const email = schema.schema.tables[0]?.columns.find(
      (column) => column.name === 'cliente_email',
    )
    expect(email?.example).toContain('ana@segredo.com')

    // Exemplo marcado para não ir à IA também não vai ao cliente MCP.
    await ctx.app
      .get(SchemaQueryService)
      .setExampleSetting(created.connection.id, {
        kind: 'TABLE',
        element: 'public.pedidos',
        property: 'cliente_email',
        sendExample: false,
      })
    const hidden = toolJson(
      await call(editor, 'get_connection_schema', {
        connectionId: created.connection.id,
      }),
    ) as typeof schema
    const hiddenEmail = hidden.schema.tables[0]?.columns.find(
      (column) => column.name === 'cliente_email',
    )
    expect(hiddenEmail?.example).toBeNull()

    const listed = toolJson(await call(editor, 'list_connections')) as {
      connections: { id: string }[]
    }
    // A entrada da lista tem só estes campos: nada de host, usuário ou senha.
    expect(
      listed.connections.find((item) => item.id === created.connection.id),
    ).toEqual({
      id: created.connection.id,
      name: 'Vendas PG',
      type: 'POSTGRES',
      language: 'SQL',
      schemaStatus: 'READY',
    })
  })

  it('MCPS-14 schema ainda não lido devolve o estado para tentar de novo', async () => {
    const connection = await createConnection(
      ctx.db,
      ctx.app.get(CryptoService),
      {
        name: 'Nunca lida',
        type: 'POSTGRES',
      },
    )
    const result = toolJson(
      await call(editor, 'get_connection_schema', {
        connectionId: connection.id,
      }),
    )
    expect(result).toMatchObject({ status: 'NEVER', retryAfterSec: 5 })
    const missing = await call(editor, 'get_connection_schema', {
      connectionId: '00000000-0000-4000-8000-000000000000',
    })
    expect(missing.isError).toBe(true)
    expect(toolJson(missing).code).toBe('CONNECTION_NOT_FOUND')
  })

  it('MCPS-12 MCPS-13 Editor não cria nem testa; Viewer não lista nem lê schema', async () => {
    // Ferramenta fora do papel nem é registrada: a chamada é recusada pelo protocolo.
    for (const name of ['create_connection', 'test_connection']) {
      await expect(
        call(editor, name, { ...pgInput, name: 'Do editor' }),
        name,
      ).rejects.toThrow(`Tool ${name} not found`)
    }
    for (const name of ['list_connections', 'get_connection_schema']) {
      await expect(
        call(viewer, name, {
          connectionId: '00000000-0000-4000-8000-000000000000',
        }),
        name,
      ).rejects.toThrow(`Tool ${name} not found`)
    }
    const rows = await ctx.db
      .select()
      .from(connections)
      .where(eq(connections.name, 'Do editor'))
    expect(rows).toEqual([])
  })

  it('MCPS-10 dados inválidos voltam com o campo do erro', async () => {
    const result = await call(admin, 'create_connection', {
      ...pgInput,
      name: 'Sem host',
      host: 'http://x',
    })
    expect(result.isError).toBe(true)
    expect(toolJson(result)).toMatchObject({
      code: 'VALIDATION_ERROR',
      fieldErrors: { host: expect.any(String) },
    })
  })

  it('MCPS-16 nenhuma resposta, nem de erro, contém a senha informada', () => {
    expect(results.length).toBeGreaterThan(5)
    expect(JSON.stringify(results)).not.toContain(SECRET)
  })
})

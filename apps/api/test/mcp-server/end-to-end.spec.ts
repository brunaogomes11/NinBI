import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SchemaRefreshService } from '../../src/schema/schema-refresh.service'
import { POSTGRES_DIALECT } from '../../src/sources/dialects'
import { programSqlSchema } from '../fakes/sql-schema-fixture'
import {
  authorize,
  authorizeParams,
  connectMcp,
  createOAuthApp,
  exchangeCode,
  pkce,
  REDIRECT_URI,
  toolJson,
} from '../oauth/oauth-support'
import { signInAs } from '../support/sign-in'

/** Do registro do cliente à revogação, só por HTTP, como um cliente MCP de verdade (T11). */
describe('fluxo completo pelo MCP', () => {
  let ctx: Awaited<ReturnType<typeof createOAuthApp>>
  beforeAll(async () => {
    ctx = await createOAuthApp()
    programSqlSchema(ctx.sql.POSTGRES, POSTGRES_DIALECT, [
      {
        schema: 'public',
        name: 'pedidos',
        columns: [
          ['mes', 'text'],
          ['valor', 'numeric'],
        ],
      },
    ])
    ctx.sql.POSTGRES.whenRead('FROM pedidos', {
      keys: ['mes', 'total'],
      rows: [['2026-01', 1]],
    })
  })
  afterAll(async () => {
    await ctx.close()
  })

  async function connectAs(role: 'ADMIN' | 'EDITOR', email: string) {
    const http = request(ctx.app.getHttpServer())
    // 1. Descoberta, como o cliente faz depois do 401.
    const challenge401 = await http.post('/mcp').send({})
    expect(challenge401.status).toBe(401)
    const metadataUrl = /resource_metadata="([^"]+)"/.exec(
      challenge401.headers['www-authenticate'] as string,
    )?.[1] as string
    const resourceMeta = await http.get(new URL(metadataUrl).pathname)
    const issuer = resourceMeta.body.authorization_servers[0] as string
    const serverMeta = await http.get('/.well-known/oauth-authorization-server')
    expect(serverMeta.body.issuer).toBe(issuer)

    // 2. Registro dinâmico.
    const registered = await http
      .post(new URL(serverMeta.body.registration_endpoint).pathname)
      .send({ client_name: `Claude (${email})`, redirect_uris: [REDIRECT_URI] })
    const clientId = registered.body.client_id as string

    // 3. Consentimento com a sessão do usuário e troca do código com PKCE.
    const { agent } = await signInAs(ctx.app, ctx.db, role, email)
    const { verifier, challenge } = pkce()
    const code = await authorize(
      agent,
      authorizeParams(clientId, challenge, {
        resource: resourceMeta.body.resource,
      }),
    )
    const tokens = await exchangeCode(ctx.app, {
      code,
      clientId,
      verifier,
      resource: resourceMeta.body.resource,
    })
    expect(tokens.status).toBe(200)
    const client = await connectMcp(
      resourceMeta.body.resource,
      tokens.body.access_token,
    )
    return { agent, client }
  }

  it('MCPS-01 MCPS-04 MCPS-10 MCPS-19 MCPS-20 MCPS-07 registra, autoriza, cria conexão e dashboard e revoga', async () => {
    const admin = await connectAs('ADMIN', 'e2e-admin@x.com')
    const created = toolJson(
      await admin.client.callTool({
        name: 'create_connection',
        arguments: {
          type: 'POSTGRES',
          name: 'Loja',
          host: 'pg.loja',
          port: 5432,
          database: 'loja',
          username: 'leitor',
          password: 'segredo',
        },
      }),
    ) as { connection: { id: string } }
    await ctx.app.get(SchemaRefreshService).whenSettled(created.connection.id)
    const schema = toolJson(
      await admin.client.callTool({
        name: 'get_connection_schema',
        arguments: { connectionId: created.connection.id },
      }),
    )
    expect(schema.status).toBe('READY')

    const editor = await connectAs('EDITOR', 'e2e-editor@x.com')
    const dashboard = toolJson(
      await editor.client.callTool({
        name: 'create_dashboard',
        arguments: {
          name: 'Vendas da loja',
          connectionId: created.connection.id,
          operations: [
            {
              type: 'create_widget',
              tabId: 'aba1',
              title: 'Total',
              query: 'SELECT sum(valor) AS total FROM pedidos',
              visualization: 'KPI',
              config: { mapping: { value: 'total', change: null } },
            },
          ],
        },
      }),
    ) as { dashboardId: string; probes: unknown[] }
    expect(dashboard.probes).toHaveLength(1)
    const page = await editor.agent.get(
      `/api/dashboards/${dashboard.dashboardId}`,
    )
    expect(page.body.tabs[0].widgets[0].title).toBe('Total')

    // Revogar em "Aplicativos" corta a chamada seguinte.
    const [grant] = (await editor.agent.get('/api/oauth/grants')).body
    expect(
      (await editor.agent.delete(`/api/oauth/grants/${grant.id}`)).status,
    ).toBe(204)
    await expect(
      editor.client.callTool({ name: 'list_dashboards', arguments: {} }),
    ).rejects.toThrow()
    // O do Admin segue valendo.
    expect(
      toolJson(
        await admin.client.callTool({
          name: 'list_connections',
          arguments: {},
        }),
      ),
    ).toHaveProperty('connections')
    await Promise.all([
      admin.client.close(),
      editor.client.close().catch(() => undefined),
    ])
  })
})

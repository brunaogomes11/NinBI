import type { Client } from '@modelcontextprotocol/client'
import {
  WIDGET_SIZE_ORDER,
  WIDGET_SIZES,
  WIDGET_VISUALIZATIONS,
} from '@ninbi/contracts'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CryptoService } from '../../src/crypto/crypto.service'
import { dashboards, widgets } from '../../src/database/schema'
import { bindSqlParams } from '../../src/queries/sql-params'
import { SourceGatewayError } from '../../src/sources/source'
import { createConnection, createDashboard } from '../factories'
import {
  connectMcp,
  createOAuthApp,
  tokensFor,
  toolJson,
} from '../oauth/oauth-support'

type Ctx = Awaited<ReturnType<typeof createOAuthApp>>

describe('ferramentas de dashboard', () => {
  let ctx: Ctx
  let connectionId: string
  let editor: Awaited<ReturnType<typeof tokensFor>>
  let other: Awaited<ReturnType<typeof tokensFor>>
  let admin: Awaited<ReturnType<typeof tokensFor>>
  let viewer: Awaited<ReturnType<typeof tokensFor>>
  let editorMcp: Client
  let otherMcp: Client
  let adminMcp: Client
  let viewerMcp: Client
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
    const connection = await createConnection(
      ctx.db,
      ctx.app.get(CryptoService),
      {
        name: 'Varejo',
        type: 'POSTGRES',
      },
    )
    connectionId = connection.id
    ctx.sql.POSTGRES.whenRead('FROM pedidos', {
      keys: ['mes', 'total'],
      rows: [
        ['2026-01', 100],
        ['2026-02', 200],
      ],
    })
    // Como os drivers: erro com o código do banco (FIX-04).
    ctx.sql.POSTGRES.whenRead(
      'FROM nao_existe',
      new SourceGatewayError('relation "nao_existe" does not exist', '42P01'),
    )
    ctx.sql.POSTGRES.whenRead(
      'FROM clientes',
      new SourceGatewayError(
        'invalid input syntax for type integer: "maria@cliente.com"',
        '22P02',
      ),
    )
    editor = await tokensFor(ctx, 'EDITOR', 'dono@x.com')
    other = await tokensFor(ctx, 'EDITOR', 'outro@x.com')
    admin = await tokensFor(ctx, 'ADMIN', 'admin@x.com')
    viewer = await tokensFor(ctx, 'VIEWER', 'viewer@x.com')
    editorMcp = await connectMcp(ctx.resource, editor.accessToken)
    otherMcp = await connectMcp(ctx.resource, other.accessToken)
    adminMcp = await connectMcp(ctx.resource, admin.accessToken)
    viewerMcp = await connectMcp(ctx.resource, viewer.accessToken)
  })
  afterAll(async () => {
    await Promise.all(
      [editorMcp, otherMcp, adminMcp, viewerMcp].map((client) =>
        client.close(),
      ),
    )
    await ctx.close()
  })

  it('MCPS-19 MCPS-20 MCPS-26 cria um dashboard com KPI e barras; a sondagem devolve só colunas', async () => {
    const created = toolJson(
      await call(editorMcp, 'create_dashboard', {
        name: 'Vendas',
        connectionId,
        operations: [
          {
            type: 'create_widget',
            tabId: 'aba1',
            title: 'Total',
            query: 'SELECT sum(valor) AS total FROM pedidos',
            visualization: 'KPI',
            config: { mapping: { value: 'total', change: null } },
          },
          {
            type: 'create_widget',
            tabId: 'aba1',
            title: 'Por mês',
            query: 'SELECT mes, sum(valor) AS total FROM pedidos GROUP BY mes',
            visualization: 'BAR',
            config: {
              mapping: {
                x: 'mes',
                series: ['total'],
                stacked: false,
                horizontal: false,
              },
            },
          },
        ],
      }),
    ) as {
      dashboardId: string
      version: number
      probes: Record<string, unknown>[]
      changes: string[]
    }
    expect(created.version).toBe(2)
    expect(created.changes).toEqual([
      'Widget criado: Total',
      'Widget criado: Por mês',
    ])
    expect(created.probes).toEqual([
      {
        widgetId: expect.any(String),
        title: 'Total',
        columns: ['mes', 'total'],
      },
      {
        widgetId: expect.any(String),
        title: 'Por mês',
        columns: ['mes', 'total'],
      },
    ])
    expect(JSON.stringify(created)).not.toContain('2026-01')
    // A sondagem pede no máximo 1 linha ao banco (mais a sentinela do limite).
    const probeReads = ctx.sql.POSTGRES.calls.filter(
      (c) => c.method === 'read' && c.sql?.includes('pedidos'),
    )
    expect(probeReads).toHaveLength(2)
    expect(probeReads.every((c) => c.opts?.maxRows === 2)).toBe(true)

    // O dashboard aparece como na interface: dono, aba inicial, widgets gravados.
    const page = await editor.agent.get(
      `/api/dashboards/${created.dashboardId}`,
    )
    expect(page.status).toBe(200)
    expect(page.body.ownerId).toBe(editor.user.id)
    expect(page.body.tabs[0].name).toBe('Aba 1')
    expect(
      page.body.tabs[0].widgets.map((w: { title: string }) => w.title),
    ).toEqual(['Total', 'Por mês'])
    const sidebar = await editor.agent.get('/api/sidebar')
    expect(JSON.stringify(sidebar.body)).toContain(created.dashboardId)
  })

  it('MCPS-17 lista só os dashboards que o usuário alcança, com a permissão; Admin vê todos', async () => {
    const mine = await createDashboard(ctx.db, {
      ownerId: other.user.id,
      connectionId,
      name: 'Do outro',
    })
    const shared = await createDashboard(ctx.db, {
      ownerId: other.user.id,
      connectionId,
      name: 'Compartilhado',
    })
    ctx.shares.grant(editor.user.id, shared.id, 'view')
    const list = toolJson(await call(editorMcp, 'list_dashboards')) as {
      dashboards: { id: string; name: string; permission: string }[]
    }
    const names = list.dashboards.map((d) => [d.name, d.permission])
    expect(names).toContainEqual(['Compartilhado', 'view'])
    expect(names).toContainEqual(['Vendas', 'owner'])
    expect(list.dashboards.map((d) => d.id)).not.toContain(mine.id)

    const all = toolJson(await call(adminMcp, 'list_dashboards')) as {
      dashboards: { id: string }[]
    }
    expect(all.dashboards.map((d) => d.id)).toEqual(
      expect.arrayContaining([mine.id, shared.id]),
    )
  })

  it('MCPS-18 lê o dashboard inteiro com versão, consultas e layout', async () => {
    const [row] = await ctx.db
      .select()
      .from(dashboards)
      .where(eq(dashboards.name, 'Vendas'))
    const dashboard = toolJson(
      await call(editorMcp, 'get_dashboard', { dashboardId: row?.id }),
    ) as {
      version: number
      permission: string
      tabs: {
        widgets: {
          title: string
          query: string
          source: string
          layout: unknown
        }[]
      }[]
    }
    expect(dashboard).toMatchObject({
      name: 'Vendas',
      version: 2,
      connectionId,
      permission: 'owner',
      refreshIntervalSec: 0,
    })
    expect(dashboard.tabs[0]?.widgets[0]).toMatchObject({
      title: 'Total',
      source: 'query',
      query: 'SELECT sum(valor) AS total FROM pedidos',
      visualization: 'KPI',
      size: 'M',
      freeSize: false,
      layout: { x: 0, y: 0, w: 6, h: 4 },
    })
  })

  it('MCPS-21 MCPS-24 versão velha é recusada sem alterar nada; o PUT da interface com a versão velha recebe 409', async () => {
    const [row] = await ctx.db
      .select()
      .from(dashboards)
      .where(eq(dashboards.name, 'Vendas'))
    const id = row?.id as string
    const before = (await editor.agent.get(`/api/dashboards/${id}`)).body
    const stale = await call(editorMcp, 'edit_dashboard', {
      dashboardId: id,
      version: 1,
      operations: [{ type: 'rename_dashboard', name: 'Mudou' }],
    })
    expect(stale.isError).toBe(true)
    expect(toolJson(stale).code).toBe('DASHBOARD_VERSION_CONFLICT')
    const [still] = await ctx.db
      .select()
      .from(dashboards)
      .where(eq(dashboards.id, id))
    expect(still?.name).toBe('Vendas')
    expect(still?.version).toBe(2)

    // Grava pelo MCP; quem está com a versão 2 na interface recebe o conflito.
    const ok = toolJson(
      await call(editorMcp, 'edit_dashboard', {
        dashboardId: id,
        version: 2,
        operations: [{ type: 'set_refresh_interval', seconds: 60 }],
      }),
    )
    expect(ok.version).toBe(3)
    const put = await editor.agent.put(`/api/dashboards/${id}`).send({
      version: before.version,
      name: before.name,
      connectionId: before.connectionId,
      filters: before.filters,
      refreshIntervalSec: before.refreshIntervalSec,
      tabs: before.tabs.map(
        (tab: {
          id: string
          name: string
          widgets: Record<string, unknown>[]
        }) => ({
          id: tab.id,
          name: tab.name,
          widgets: tab.widgets.map((w) => ({
            id: w.id,
            title: w.title,
            cypher: w.cypher,
            visualization: w.visualization,
            config: w.config,
            layout: w.layout,
          })),
        }),
      ),
    })
    expect(put.status).toBe(409)
    expect(put.body.code).toBe('DASHBOARD_VERSION_CONFLICT')
    const reopened = await editor.agent.get(`/api/dashboards/${id}`)
    expect(reopened.body.refreshIntervalSec).toBe(60)
  })

  it('MCPS-22 MCPS-26 consulta com escrita não grava; consulta que falha grava e devolve o erro', async () => {
    const [row] = await ctx.db
      .select()
      .from(dashboards)
      .where(eq(dashboards.name, 'Vendas'))
    const id = row?.id as string
    const write = await call(editorMcp, 'edit_dashboard', {
      dashboardId: id,
      version: 3,
      operations: [
        {
          type: 'create_widget',
          tabId: 'x',
          title: 'X',
          query: 'SELECT 1',
          visualization: 'TABLE',
        },
      ],
    })
    expect(toolJson(write)).toMatchObject({
      code: 'INVALID_OPERATION',
      operationIndex: 0,
    })

    const tabId = (await editor.agent.get(`/api/dashboards/${id}`)).body.tabs[0]
      .id
    const blocked = await call(editorMcp, 'edit_dashboard', {
      dashboardId: id,
      version: 3,
      operations: [
        {
          type: 'create_widget',
          tabId,
          title: 'Apaga',
          query: 'DELETE FROM pedidos',
          visualization: 'TABLE',
        },
      ],
    })
    expect(blocked.isError).toBe(true)
    expect(toolJson(blocked).code).toBe('INVALID_OPERATION')
    const count = await ctx.db
      .select()
      .from(widgets)
      .where(eq(widgets.dashboardId, id))
    expect(count).toHaveLength(2)

    const failing = toolJson(
      await call(editorMcp, 'edit_dashboard', {
        dashboardId: id,
        version: 3,
        operations: [
          {
            type: 'create_widget',
            tabId,
            title: 'Quebrado',
            query: 'SELECT * FROM nao_existe',
            visualization: 'TABLE',
          },
        ],
      }),
    ) as {
      version: number
      probes: {
        title: string
        error?: { code: string; message: string }
        rows?: unknown
      }[]
    }
    expect(failing.version).toBe(4)
    expect(failing.probes).toEqual([
      {
        widgetId: expect.any(String),
        title: 'Quebrado',
        error: { code: 'QUERY_FAILED', message: expect.any(String) },
      },
    ])
    expect(
      await ctx.db.select().from(widgets).where(eq(widgets.dashboardId, id)),
    ).toHaveLength(3)
  })

  it('MCPS-26 erro de execução com valor do banco chega à IA só com o código; erro de sintaxe traz a mensagem', async () => {
    const created = toolJson(
      await call(editorMcp, 'create_dashboard', {
        name: 'Vazamento',
        connectionId,
        operations: [
          {
            type: 'create_widget',
            tabId: 'aba1',
            title: 'Cast',
            query: 'SELECT CAST(email AS integer) AS n FROM clientes',
            visualization: 'TABLE',
          },
          {
            type: 'create_widget',
            tabId: 'aba1',
            title: 'Tabela errada',
            query: 'SELECT * FROM nao_existe',
            visualization: 'TABLE',
          },
        ],
      }),
    ) as {
      probes: { title: string; error?: { code: string; message: string } }[]
    }
    expect(created.probes.map((probe) => [probe.title, probe.error])).toEqual([
      [
        'Cast',
        {
          code: 'QUERY_FAILED',
          message: 'Erro de execução no PostgreSQL: 22P02',
        },
      ],
      [
        'Tabela errada',
        {
          code: 'QUERY_FAILED',
          message: 'relation "nao_existe" does not exist',
        },
      ],
    ])
    expect(JSON.stringify(created)).not.toContain('maria@cliente.com')
  })

  it('MCPS-22 criação com operação recusada não deixa dashboard gravado', async () => {
    const before = await ctx.db.select().from(dashboards)
    for (const operations of [
      [
        {
          type: 'create_widget',
          tabId: 'aba1',
          title: 'Apaga',
          query: 'DELETE FROM pedidos',
          visualization: 'TABLE',
        },
      ],
      [{ type: 'rename_tab', tabId: 'nao-existe', name: 'X' }],
      [{ type: 'operacao_inventada' }],
    ]) {
      const result = await call(editorMcp, 'create_dashboard', {
        name: 'Não deve ficar',
        connectionId,
        operations,
      })
      expect(result.isError, JSON.stringify(operations)).toBe(true)
    }
    expect(await ctx.db.select().from(dashboards)).toEqual(before)
  })

  it('MCPS-23 quem só vê é recusado ao editar; sem acesso e inexistente dão o mesmo erro', async () => {
    const shared = await createDashboard(ctx.db, {
      ownerId: other.user.id,
      connectionId,
      name: 'Só ver',
    })
    ctx.shares.grant(editor.user.id, shared.id, 'view')
    const denied = await call(editorMcp, 'edit_dashboard', {
      dashboardId: shared.id,
      version: 1,
      operations: [{ type: 'rename_dashboard', name: 'Invadido' }],
    })
    expect(toolJson(denied).code).toBe('DASHBOARD_EDIT_FORBIDDEN')
    const [row] = await ctx.db
      .select()
      .from(dashboards)
      .where(eq(dashboards.id, shared.id))
    expect(row?.name).toBe('Só ver')

    const hidden = await createDashboard(ctx.db, {
      ownerId: other.user.id,
      connectionId,
      name: 'Privado',
    })
    const noAccess = toolJson(
      await call(editorMcp, 'get_dashboard', { dashboardId: hidden.id }),
    )
    const missing = toolJson(
      await call(editorMcp, 'get_dashboard', {
        dashboardId: '00000000-0000-4000-8000-000000000000',
      }),
    )
    expect(noAccess).toEqual(missing)
    expect(noAccess.code).toBe('DASHBOARD_NOT_FOUND')
    const editHidden = toolJson(
      await call(editorMcp, 'edit_dashboard', {
        dashboardId: hidden.id,
        version: 1,
        operations: [{ type: 'rename_dashboard', name: 'X' }],
      }),
    )
    expect(editHidden.code).toBe('DASHBOARD_NOT_FOUND')
  })

  it('MCPS-19 Viewer não cria nem edita', async () => {
    const names = (await viewerMcp.listTools()).tools.map((tool) => tool.name)
    expect(names).not.toContain('create_dashboard')
    expect(names).not.toContain('edit_dashboard')
    await expect(
      call(viewerMcp, 'create_dashboard', { name: 'X', connectionId }),
    ).rejects.toThrow('Tool create_dashboard not found')
  })

  it('MCPS-25 a descrição explica todas as visualizações e o mapeamento de cada uma', async () => {
    const tool = (await editorMcp.listTools()).tools.find(
      (item) => item.name === 'edit_dashboard',
    )
    for (const visualization of WIDGET_VISUALIZATIONS) {
      expect(tool?.description, visualization).toContain(
        `- ${visualization}: config`,
      )
    }
    expect(tool?.description).toContain(
      'BAR: config { mapping: { x: coluna, series: coluna[], stacked: boolean, horizontal: boolean } }',
    )
    expect(tool?.description).toContain(
      'KPI: config { mapping: { value: coluna, change: coluna | null } }',
    )
  })

  it('MCPS-25 a descrição ensina filtros como $parametro, o único estilo que o NinBI troca em SQL', async () => {
    const tool = (await editorMcp.listTools()).tools.find(
      (item) => item.name === 'edit_dashboard',
    )
    const description = tool?.description ?? ''
    expect(description).toContain('$parametro em todos os bancos')
    expect(description).toContain('nunca use :parametro nem @parametro')
    const example = '$nome IS NULL OR coluna = $nome'
    expect(description).toContain(example)
    // O exemplo da descrição vira marcador do driver nos três estilos de banco SQL.
    for (const style of ['dollar', 'question', 'at'] as const) {
      const bound = bindSqlParams(
        `SELECT 1 FROM t WHERE ${example}`,
        { nome: 'x' },
        style,
      )
      expect(bound.text, style).not.toContain('$nome')
      expect(bound.values, style).toContain('x')
    }
  })

  it('TAM-31 as ferramentas descrevem os três tamanhos, com as medidas dos contratos', async () => {
    const tools = (await editorMcp.listTools()).tools
    for (const name of ['edit_dashboard', 'create_dashboard']) {
      const tool = tools.find((item) => item.name === name)
      for (const size of WIDGET_SIZE_ORDER) {
        const { w, h } = WIDGET_SIZES[size]
        expect(tool?.description).toContain(`- ${size} (${w}x${h}): `)
      }
      expect(tool?.description).toContain('size?')
    }
  })

  it('TAM-26 TAM-29 medida livre aparece na leitura e continua depois de mover', async () => {
    const created = toolJson(
      await call(editorMcp, 'create_dashboard', {
        name: 'Medida livre',
        connectionId,
        operations: [
          {
            type: 'create_widget',
            tabId: 'aba1',
            title: 'Antigo',
            query: 'SELECT sum(valor) AS total FROM pedidos',
            visualization: 'TABLE',
            size: 'P',
          },
        ],
      }),
    ) as { dashboardId: string; version: number; widgets: unknown[] }
    expect(created.widgets).toEqual([
      {
        widgetId: expect.any(String),
        title: 'Antigo',
        size: 'P',
        freeSize: false,
        layout: { x: 0, y: 0, ...WIDGET_SIZES.P },
      },
    ])
    // Como um dashboard salvo antes dos três tamanhos.
    await ctx.db
      .update(widgets)
      .set({ w: 4, h: 4 })
      .where(eq(widgets.title, 'Antigo'))
    const read = toolJson(
      await call(editorMcp, 'get_dashboard', {
        dashboardId: created.dashboardId,
      }),
    ) as { tabs: { widgets: { id: string }[] }[] }
    expect(read.tabs[0]?.widgets[0]).toMatchObject({
      size: 'M',
      freeSize: true,
      layout: { x: 0, y: 0, w: 4, h: 4 },
    })

    const moved = toolJson(
      await call(editorMcp, 'edit_dashboard', {
        dashboardId: created.dashboardId,
        version: created.version,
        operations: [
          {
            type: 'move_widget',
            widgetId: read.tabs[0]?.widgets[0]?.id,
            layout: { x: 2, y: 3 },
          },
        ],
      }),
    ) as { widgets: unknown[] }
    expect(moved.widgets).toEqual([
      {
        widgetId: read.tabs[0]?.widgets[0]?.id,
        title: 'Antigo',
        size: 'M',
        freeSize: true,
        layout: { x: 2, y: 3, w: 4, h: 4 },
      },
    ])
  })

  it('TAM-28 size em conflito com w/h numa operação posterior não grava nenhuma', async () => {
    const created = toolJson(
      await call(editorMcp, 'create_dashboard', {
        name: 'Atômico',
        connectionId,
      }),
    ) as { dashboardId: string; version: number }
    const refused = toolJson(
      await call(editorMcp, 'edit_dashboard', {
        dashboardId: created.dashboardId,
        version: created.version,
        operations: [
          { type: 'rename_dashboard', name: 'Mudou' },
          { type: 'create_tab', ref: 'nova', name: 'Nova' },
          {
            type: 'create_widget',
            tabId: 'nova',
            title: 'Conflito',
            query: 'SELECT sum(valor) AS total FROM pedidos',
            visualization: 'TABLE',
            size: 'P',
            layout: { x: 0, y: 0, w: 6 },
          },
        ],
      }),
    )
    expect(refused.code).toBe('INVALID_OPERATION')
    expect(refused.message).toContain('size P é 3x2')
    const read = toolJson(
      await call(editorMcp, 'get_dashboard', {
        dashboardId: created.dashboardId,
      }),
    ) as { name: string; version: number; tabs: unknown[] }
    expect(read).toMatchObject({ name: 'Atômico', version: created.version })
    expect(read.tabs).toHaveLength(1)
  })

  it('MCPS-26 nenhuma resposta traz linhas de dados', () => {
    const text = JSON.stringify(results)
    expect(text).not.toContain('"rows"')
    expect(text).not.toContain('2026-02')
  })
})

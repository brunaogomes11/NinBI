import { randomUUID } from 'node:crypto'
import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CryptoService } from '../../src/crypto/crypto.service'
import {
  connections,
  dashboardTabs,
  llmSettings,
} from '../../src/database/schema'
import { createConnection, createDashboard } from '../factories'
import {
  connectMcp,
  createOAuthApp,
  tokensFor,
  toolJson,
} from '../oauth/oauth-support'
import {
  type ResourceIds,
  seedOrganization,
} from '../support/organization-seed'

/** Recursos da própria organização, para chegar até a referência estrangeira do corpo. */
interface Own {
  dashboard: string
  connection: string
  tab: string
}

interface ForeignCall {
  path: string
  body?: unknown
  /** 404 no caminho; 400 quando o id vem no corpo e o campo é que está errado. */
  status: 404 | 400
}

type Coverage =
  /** Aceita ids: com os de outra organização responde igual a ids que não existem. */
  | { foreign: (ids: ResourceIds, own: Own) => ForeignCall[] }
  /** Lista ou lê algo da organização inteira: nada da outra aparece. */
  | { list: true }
  /** Não alcança recurso de organização; o motivo fica escrito. */
  | { none: string }

const WIDGET_DRAFT = {
  title: 'W',
  cypher: null,
  visualization: 'TABLE',
  config: {},
}
const CONNECTION = {
  type: 'NEO4J',
  name: 'Tomada',
  uri: 'neo4j://h:7687',
  username: 'u',
}
const LAYOUT = { x: 0, y: 0, w: 2, h: 2 }

function dashboardBody(
  own: Own,
  input: { connectionId?: string; tabId?: string; widget?: object } = {},
) {
  return {
    version: 1,
    name: 'Painel',
    connectionId: input.connectionId ?? own.connection,
    tabs: [
      {
        id: input.tabId ?? own.tab,
        name: 'Aba',
        widgets: input.widget
          ? [
              {
                id: randomUUID(),
                ...WIDGET_DRAFT,
                layout: LAYOUT,
                ...input.widget,
              },
            ]
          : [],
      },
    ],
  }
}

const mcpCall = (connectionId: string) => ({
  connectionId,
  tool: 'tickets',
  listPath: ['tickets'],
  arguments: {},
  filterBindings: {},
})

const aiBody = (widgetId: string, connectionId?: string) => ({
  prompt: 'vendas',
  widgetId,
  ...(connectionId ? { connectionId } : {}),
  widget: WIDGET_DRAFT,
})

const assistantBody = (own: Own, connectionId = own.connection) => ({
  message: 'crie um widget',
  draft: {
    name: 'Painel',
    connectionId,
    activeTabId: own.tab,
    tabs: [{ id: own.tab, name: 'Aba', widgets: [] }],
    filters: [],
  },
})

/** Toda rota da API. Rota nova sem linha aqui quebra o teste (ORG-10). */
const ROUTES: Record<string, Coverage> = {
  'GET /api/ai/status': { list: true },
  'POST /api/dashboards/:id/ai/widget': {
    foreign: (ids, own) => [
      {
        path: `/api/dashboards/${ids.dashboard}/ai/widget`,
        body: aiBody(ids.widget),
        status: 404,
      },
      {
        path: `/api/dashboards/${own.dashboard}/ai/widget`,
        body: aiBody(randomUUID(), ids.connection),
        status: 404,
      },
    ],
  },
  'GET /api/dashboards/:id/assistant/messages': {
    foreign: (ids) => [
      {
        path: `/api/dashboards/${ids.dashboard}/assistant/messages`,
        status: 404,
      },
    ],
  },
  'DELETE /api/dashboards/:id/assistant/messages': {
    foreign: (ids) => [
      {
        path: `/api/dashboards/${ids.dashboard}/assistant/messages`,
        status: 404,
      },
    ],
  },
  'POST /api/dashboards/:id/assistant/messages': {
    foreign: (ids, own) => [
      {
        path: `/api/dashboards/${ids.dashboard}/assistant/messages`,
        body: assistantBody(own),
        status: 404,
      },
      {
        path: `/api/dashboards/${own.dashboard}/assistant/messages`,
        body: assistantBody(own, ids.connection),
        status: 404,
      },
    ],
  },
  'POST /api/auth/signup': { none: 'só pede um link por e-mail' },
  'POST /api/auth/signup/link': { none: 'exige o token do link' },
  'POST /api/auth/signup/complete': { none: 'exige o token do link' },
  'POST /api/auth/password-reset': { none: 'só pede um link por e-mail' },
  'POST /api/auth/password-reset/link': { none: 'exige o token do link' },
  'POST /api/auth/password-reset/complete': { none: 'exige o token do link' },
  'GET /api/invitations': { list: true },
  'POST /api/invitations': { none: 'só cria na organização atual' },
  'POST /api/invitations/:id/resend': {
    foreign: (ids) => [
      { path: `/api/invitations/${ids.invitation}/resend`, status: 404 },
    ],
  },
  'DELETE /api/invitations/:id': {
    foreign: (ids) => [
      { path: `/api/invitations/${ids.invitation}`, status: 404 },
    ],
  },
  'POST /api/invitations/link': { none: 'exige o token do convite' },
  'POST /api/invitations/accept': { none: 'exige o token do convite' },
  'POST /api/invitations/signup': { none: 'exige o token do convite' },
  'POST /api/auth/login': { none: 'só a própria conta' },
  'POST /api/auth/logout': { none: 'só a própria sessão' },
  'POST /api/auth/password': { none: 'só a própria conta' },
  'POST /api/auth/initial-password': { none: 'só a própria conta' },
  'GET /api/auth/me': { list: true },
  'GET /api/connections': { list: true },
  'POST /api/connections': { none: 'só cria na organização atual' },
  'POST /api/connections/test': { none: 'testa o que veio no corpo' },
  'POST /api/connections/:id/test': {
    foreign: (ids) => [
      {
        path: `/api/connections/${ids.connection}/test`,
        body: CONNECTION,
        status: 404,
      },
    ],
  },
  'PATCH /api/connections/:id': {
    foreign: (ids) => [
      {
        path: `/api/connections/${ids.connection}`,
        body: CONNECTION,
        status: 404,
      },
    ],
  },
  'DELETE /api/connections/:id': {
    foreign: (ids) => [
      { path: `/api/connections/${ids.connection}`, status: 404 },
    ],
  },
  'GET /api/connections/:id/schema': {
    foreign: (ids) => [
      { path: `/api/connections/${ids.connection}/schema`, status: 404 },
    ],
  },
  'POST /api/connections/:id/schema/refresh': {
    foreign: (ids) => [
      {
        path: `/api/connections/${ids.connection}/schema/refresh`,
        status: 404,
      },
    ],
  },
  'PUT /api/connections/:id/schema/example-settings': {
    foreign: (ids) => [
      {
        path: `/api/connections/${ids.connection}/schema/example-settings`,
        body: {
          kind: 'LABEL',
          element: 'Pessoa',
          property: 'cpf',
          sendExample: false,
        },
        status: 404,
      },
    ],
  },
  'GET /api/dashboards': { list: true },
  'POST /api/dashboards': {
    foreign: (ids) => [
      {
        path: '/api/dashboards',
        body: { name: 'Painel', connectionId: ids.connection },
        status: 400,
      },
    ],
  },
  'GET /api/dashboards/:id': {
    foreign: (ids) => [
      { path: `/api/dashboards/${ids.dashboard}`, status: 404 },
    ],
  },
  'PUT /api/dashboards/:id': {
    foreign: (ids, own) => [
      {
        path: `/api/dashboards/${ids.dashboard}`,
        body: dashboardBody(own),
        status: 404,
      },
      {
        path: `/api/dashboards/${own.dashboard}`,
        body: dashboardBody(own, { connectionId: ids.connection }),
        status: 400,
      },
      {
        path: `/api/dashboards/${own.dashboard}`,
        body: dashboardBody(own, {
          widget: { mcpCall: mcpCall(ids.mcpConnection) },
        }),
        status: 400,
      },
    ],
  },
  'PUT /api/dashboards/:id/icon': {
    foreign: (ids) => [
      {
        path: `/api/dashboards/${ids.dashboard}/icon`,
        body: { icon: null },
        status: 404,
      },
    ],
  },
  'DELETE /api/dashboards/:id': {
    foreign: (ids) => [
      { path: `/api/dashboards/${ids.dashboard}`, status: 404 },
    ],
  },
  'POST /api/dashboards/:id/filters/:filterId/options': {
    foreign: (ids, own) => [
      {
        path: `/api/dashboards/${ids.dashboard}/filters/${ids.filter}/options`,
        status: 404,
      },
      {
        path: `/api/dashboards/${own.dashboard}/filters/${ids.filter}/options`,
        status: 404,
      },
    ],
  },
  'POST /api/dashboards/:id/filter-options': {
    foreign: (ids, own) => [
      {
        path: `/api/dashboards/${ids.dashboard}/filter-options`,
        body: { cypher: 'RETURN 1' },
        status: 404,
      },
      {
        path: `/api/dashboards/${own.dashboard}/filter-options`,
        body: { cypher: 'RETURN 1', connectionId: ids.connection },
        status: 404,
      },
    ],
  },
  'POST /api/dashboards/:id/query': {
    foreign: (ids, own) => [
      {
        path: `/api/dashboards/${ids.dashboard}/query`,
        body: { cypher: 'RETURN 1' },
        status: 404,
      },
      {
        path: `/api/dashboards/${own.dashboard}/query`,
        body: { cypher: 'RETURN 1', connectionId: ids.connection },
        status: 404,
      },
    ],
  },
  'POST /api/dashboards/:id/mcp/preview': {
    foreign: (ids, own) => [
      {
        path: `/api/dashboards/${ids.dashboard}/mcp/preview`,
        body: { call: mcpCall(ids.mcpConnection) },
        status: 404,
      },
      {
        path: `/api/dashboards/${own.dashboard}/mcp/preview`,
        body: { call: mcpCall(ids.mcpConnection) },
        status: 404,
      },
    ],
  },
  'POST /api/dashboards/:id/widgets/:widgetId/run': {
    foreign: (ids, own) => [
      {
        path: `/api/dashboards/${ids.dashboard}/widgets/${ids.widget}/run`,
        body: {},
        status: 404,
      },
      {
        path: `/api/dashboards/${own.dashboard}/widgets/${ids.widget}/run`,
        body: {},
        status: 404,
      },
    ],
  },
  'GET /api/dashboards/:id/shares': {
    foreign: (ids) => [
      { path: `/api/dashboards/${ids.dashboard}/shares`, status: 404 },
    ],
  },
  'POST /api/dashboards/:id/shares': {
    foreign: (ids, own) => [
      {
        path: `/api/dashboards/${ids.dashboard}/shares`,
        body: { recipient: { type: 'EVERYONE' }, permission: 'view' },
        status: 404,
      },
      {
        path: `/api/dashboards/${own.dashboard}/shares`,
        body: {
          recipient: { type: 'USER', userId: ids.user },
          permission: 'view',
        },
        status: 400,
      },
      {
        path: `/api/dashboards/${own.dashboard}/shares`,
        body: {
          recipient: { type: 'TEAM', teamId: ids.team },
          permission: 'view',
        },
        status: 400,
      },
    ],
  },
  'PATCH /api/dashboards/:id/shares/:shareId': {
    foreign: (ids, own) => [
      {
        path: `/api/dashboards/${ids.dashboard}/shares/${ids.share}`,
        body: { permission: 'view' },
        status: 404,
      },
      {
        path: `/api/dashboards/${own.dashboard}/shares/${ids.share}`,
        body: { permission: 'view' },
        status: 404,
      },
    ],
  },
  'DELETE /api/dashboards/:id/shares/:shareId': {
    foreign: (ids, own) => [
      {
        path: `/api/dashboards/${ids.dashboard}/shares/${ids.share}`,
        status: 404,
      },
      {
        path: `/api/dashboards/${own.dashboard}/shares/${ids.share}`,
        status: 404,
      },
    ],
  },
  'GET /api/dashboards/:id/share-candidates': {
    foreign: (ids) => [
      {
        path: `/api/dashboards/${ids.dashboard}/share-candidates`,
        status: 404,
      },
    ],
  },
  'GET /api/health': { none: 'só o estado do banco' },
  'GET /api/llm-config': { list: true },
  'PUT /api/llm-config': { none: 'só grava na organização atual' },
  'DELETE /api/llm-config': { none: 'coberta em ORG-08' },
  'POST /api/llm-config/test': { none: 'coberta em ORG-08' },
  'GET /api/map-config': { none: 'configuração do servidor' },
  'GET /api/mcp/connections': { list: true },
  'POST /api/mcp/connections': { none: 'só cria na organização atual' },
  'POST /api/mcp/connections/test': { none: 'testa o que veio no corpo' },
  'GET /api/mcp/connections/:id/tools': {
    foreign: (ids) => [
      {
        path: `/api/mcp/connections/${ids.mcpConnection}/tools`,
        status: 404,
      },
    ],
  },
  'PATCH /api/mcp/connections/:id': {
    foreign: (ids) => [
      {
        path: `/api/mcp/connections/${ids.mcpConnection}`,
        body: { name: 'Tomada' },
        status: 404,
      },
    ],
  },
  'POST /api/oauth/register': { none: 'registra um aplicativo, sem dono' },
  'POST /api/oauth/token': { none: 'exige o código secreto' },
  'POST /api/oauth/revoke': { none: 'exige o token secreto' },
  'GET /api/oauth/authorize/info': { none: 'só a própria conta' },
  'POST /api/oauth/authorize': { none: 'autoriza só a própria conta' },
  'GET /api/oauth/mcp-info': { none: 'configuração do servidor' },
  'GET /api/oauth/grants': { list: true },
  'DELETE /api/oauth/grants/:id': {
    foreign: (ids) => [{ path: `/api/oauth/grants/${ids.grant}`, status: 404 }],
  },
  'GET /.well-known/oauth-protected-resource': { none: 'metadados públicos' },
  'GET /.well-known/oauth-protected-resource/mcp': {
    none: 'metadados públicos',
  },
  'GET /.well-known/oauth-authorization-server': {
    none: 'metadados públicos',
  },
  'ALL /mcp': { none: 'coberta ferramenta a ferramenta, abaixo' },
  'PATCH /api/organization': { none: 'só a organização atual' },
  'POST /api/organization/deletion': { none: 'só a organização atual' },
  'POST /api/organizations': { none: 'só cria uma organização nova' },
  'DELETE /api/organizations/:id/deletion': {
    foreign: (ids) => [
      {
        path: `/api/organizations/${ids.organization}/deletion`,
        status: 404,
      },
    ],
  },
  'GET /api/platform/organizations': {
    none: 'só o operador; coberta em test/platform',
  },
  'POST /api/platform/organizations': {
    none: 'só o operador; coberta em test/platform',
  },
  'POST /api/platform/organizations/:id/first-admin': {
    none: 'só o operador; coberta em test/platform',
  },
  'POST /api/platform/organizations/:id/suspension': {
    none: 'só o operador; coberta em test/platform',
  },
  'DELETE /api/platform/organizations/:id/suspension': {
    none: 'só o operador; coberta em test/platform',
  },
  'GET /api/sidebar': { list: true },
  'PUT /api/sidebar': { none: 'coberta à parte: ignora ids que não alcança' },
  'GET /api/teams': { list: true },
  'POST /api/teams': {
    foreign: (ids) => [
      {
        path: '/api/teams',
        body: { name: 'Nova', memberIds: [ids.user] },
        status: 400,
      },
    ],
  },
  'PATCH /api/teams/:id': {
    foreign: (ids) => [
      { path: `/api/teams/${ids.team}`, body: { name: 'X' }, status: 404 },
    ],
  },
  'DELETE /api/teams/:id': {
    foreign: (ids) => [{ path: `/api/teams/${ids.team}`, status: 404 }],
  },
  'GET /api/users': { list: true },
  'GET /api/users/usage': { none: 'só a contagem da organização atual' },
  'PATCH /api/users/:id/role': {
    foreign: (ids) => [
      {
        path: `/api/users/${ids.user}/role`,
        body: { role: 'VIEWER' },
        status: 404,
      },
    ],
  },
  'POST /api/users/:id/deactivate': {
    foreign: (ids) => [
      { path: `/api/users/${ids.user}/deactivate`, status: 404 },
    ],
  },
  'POST /api/users/:id/reactivate': {
    foreign: (ids) => [
      { path: `/api/users/${ids.user}/reactivate`, status: 404 },
    ],
  },
}

interface Layer {
  route?: { path: string; methods: Record<string, boolean> }
}

/** As rotas que os controllers registraram, tiradas do próprio Express. */
function registeredRoutes(app: INestApplication): string[] {
  const { stack } = app.getHttpAdapter().getInstance().router as {
    stack: Layer[]
  }
  const routes = stack.flatMap(({ route }) => {
    if (!route || !/^\/(api|mcp|\.well-known)\b/.test(route.path)) return []
    const methods = Object.keys(route.methods)
    // `@All()` registra cada método do HTTP.
    return methods.length > 10
      ? [`ALL ${route.path}`]
      : methods.map((method) => `${method.toUpperCase()} ${route.path}`)
  })
  return [...new Set(routes)].sort()
}

const LABEL = 'org-b'

let ctx: Awaited<ReturnType<typeof createOAuthApp>>
let b: Awaited<ReturnType<typeof seedOrganization>>
let own: Own
let agent: request.Agent
let accessToken: string

/** Tudo o que a organização B tem, para provar que nada mudou. */
async function snapshotOfB(): Promise<string> {
  const tables = [
    'assistant_messages',
    'connection_schemas',
    'connections',
    'dashboard_shares',
    'dashboard_tabs',
    'dashboards',
    'invitations',
    'llm_settings',
    'mcp_connections',
    'memberships',
    'oauth_grants',
    'schema_example_opt_outs',
    'sidebar_layouts',
    'team_members',
    'teams',
    'widgets',
  ]
  const rows = await Promise.all([
    ...tables.map((table) =>
      ctx.db.execute(
        `select * from ${table} where organization_id = '${b.organizationId}' order by 1, 2, 3`,
      ),
    ),
    ctx.db.execute(
      `select * from users where id in ('${b.admin.id}', '${b.member.id}') order by id`,
    ),
  ])
  return JSON.stringify(rows.map((result) => result.rows))
}

beforeAll(async () => {
  ctx = await createOAuthApp({ realShares: true })
  const crypto = ctx.app.get(CryptoService)
  const signedIn = await tokensFor(ctx, 'ADMIN', 'admin-a@x.com')
  accessToken = signedIn.accessToken
  agent = signedIn.agent
  const connection = await createConnection(ctx.db, crypto, { name: 'A' })
  const dashboard = await createDashboard(ctx.db, {
    ownerId: signedIn.user.id,
    connectionId: connection.id,
  })
  own = {
    dashboard: dashboard.id,
    connection: connection.id,
    tab: randomUUID(),
  }
  await ctx.db.insert(dashboardTabs).values({
    id: own.tab,
    dashboardId: dashboard.id,
    name: 'Aba',
    position: 0,
  })
  await ctx.db.insert(llmSettings).values({
    provider: 'OLLAMA',
    model: 'modelo-a',
    baseUrl: 'http://ollama',
    updatedAt: new Date(),
  })
  b = await seedOrganization(ctx.db, crypto, LABEL)
})
afterAll(() => ctx.close())

const NOWHERE = new Proxy({} as ResourceIds, { get: () => randomUUID() })

function send(method: string, call: ForeignCall) {
  const verb = method.toLowerCase() as
    | 'get'
    | 'post'
    | 'put'
    | 'patch'
    | 'delete'
  const req = agent[verb](call.path)
  return call.body === undefined ? req : req.send(call.body as object)
}

const foreignRoutes = Object.entries(ROUTES).flatMap(([route, coverage]) =>
  'foreign' in coverage ? [[route, coverage.foreign] as const] : [],
)
const listRoutes = Object.entries(ROUTES).flatMap(([route, coverage]) =>
  'list' in coverage ? [route] : [],
)

describe('isolamento entre organizações nas rotas', () => {
  it('ORG-10 toda rota da API está coberta aqui', () => {
    expect(registeredRoutes(ctx.app)).toEqual(Object.keys(ROUTES).sort())
  })

  it.each(foreignRoutes)(
    'ORG-02 %s com ids de outra organização responde como id inexistente e não altera nada',
    async (route, foreign) => {
      const [method = ''] = route.split(' ')
      const before = await snapshotOfB()
      const missing = foreign(NOWHERE, own)
      for (const [index, call] of foreign(b.ids, own).entries()) {
        const response = await send(method, call)
        expect(response.status, JSON.stringify(response.body)).toBe(call.status)
        const nonexistent = await send(method, missing[index] as ForeignCall)
        expect(response.body).toEqual(nonexistent.body)
        expect(response.status).toBe(nonexistent.status)
      }
      expect(await snapshotOfB()).toBe(before)
    },
  )

  it.each(listRoutes)(
    'ORG-09 %s não mostra nada da outra organização',
    async (route) => {
      const [method = '', path = ''] = route.split(' ')
      const query = path === '/api/oauth/grants' ? '?all=true' : ''
      const response = await send(method, { path: path + query, status: 404 })
      expect(response.status).toBe(200)
      const text = JSON.stringify(response.body)
      expect(text).not.toContain(LABEL)
      for (const id of Object.values(b.ids)) expect(text).not.toContain(id)
    },
  )

  it('ORG-02 salvar com o id de uma aba ou de um widget de outra organização é recusado, sem erro 500', async () => {
    const before = await snapshotOfB()
    for (const body of [
      dashboardBody(own, { tabId: b.ids.tab }),
      dashboardBody(own, { widget: { id: b.ids.widget } }),
    ]) {
      const response = await agent
        .put(`/api/dashboards/${own.dashboard}`)
        .send(body)
      expect(response.status).toBe(400)
    }
    expect(await snapshotOfB()).toBe(before)
  })

  it('ORG-02 a sidebar descarta dashboards de outra organização', async () => {
    const response = await agent.put('/api/sidebar').send({
      items: [
        { type: 'dashboard', id: b.ids.dashboard },
        { type: 'dashboard', id: own.dashboard },
      ],
    })
    expect(response.status).toBe(200)
    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual([
      own.dashboard,
    ])
  })

  it('ORG-07 a busca de destinatários só oferece quem é da organização', async () => {
    const response = await agent
      .get(`/api/dashboards/${own.dashboard}/share-candidates`)
      .query({ q: LABEL })
    expect(response.status).toBe(200)
    expect(response.body).toEqual({ everyone: true, teams: [], users: [] })
  })

  it('ORG-08 testar e remover o LLM usa só a configuração da organização', async () => {
    // A mesma configuração de B, sem a chave: a de B não pode completar a de A.
    const test = await agent
      .post('/api/llm-config/test')
      .send({ provider: 'OPENAI', model: `${LABEL}-modelo` })
    expect(test.status).toBe(400)
    const before = await snapshotOfB()
    expect((await agent.delete('/api/llm-config')).status).toBe(204)
    expect(await snapshotOfB()).toBe(before)
    expect((await agent.get('/api/llm-config')).body).toEqual({
      configured: false,
    })
    expect(await ctx.db.select().from(llmSettings)).toHaveLength(1)
  })

  it('ORG-06 o nome já usado por outra organização está livre nesta', async () => {
    const response = await agent.post('/api/connections').send({
      type: 'NEO4J',
      name: `${LABEL} conexao`,
      uri: 'neo4j://h:7687',
      username: 'u',
      password: 'p',
    })
    expect(response.status).toBe(201)
    await ctx.db.execute(
      `delete from connections where id = '${response.body.id}'`,
    )
  })
})

/** Toda ferramenta MCP, com os argumentos que levam a um recurso da organização B. */
const TOOLS: Record<
  string,
  { foreign: (ids: ResourceIds) => object } | { list: true } | { none: string }
> = {
  list_connections: { list: true },
  get_connection_schema: {
    foreign: (ids) => ({ connectionId: ids.connection }),
  },
  test_connection: { none: 'testa o que veio nos argumentos' },
  create_connection: { none: 'só cria na organização atual' },
  list_dashboards: { list: true },
  get_dashboard: { foreign: (ids) => ({ dashboardId: ids.dashboard }) },
  create_dashboard: {
    foreign: (ids) => ({ name: 'Painel', connectionId: ids.connection }),
  },
  edit_dashboard: {
    foreign: (ids) => ({
      dashboardId: ids.dashboard,
      version: 1,
      operations: [{ op: 'rename_dashboard', name: 'Tomado' }],
    }),
  },
}

describe('isolamento entre organizações no MCP', () => {
  it('ORG-10 ORG-02 toda ferramenta trata recurso de outra organização como inexistente', async () => {
    const client = await connectMcp(ctx.resource, accessToken)
    try {
      const { tools } = await client.listTools()
      expect(tools.map((tool) => tool.name).sort()).toEqual(
        Object.keys(TOOLS).sort(),
      )
      const before = await snapshotOfB()
      for (const [name, coverage] of Object.entries(TOOLS)) {
        if ('none' in coverage) continue
        const call = (args: object) =>
          client.callTool({ name, arguments: args as Record<string, unknown> })
        if ('list' in coverage) {
          const result = await call({})
          expect(result.isError, name).toBeFalsy()
          expect(JSON.stringify(toolJson(result)), name).toContain(
            own.connection,
          )
          expect(JSON.stringify(result), name).not.toContain(LABEL)
          continue
        }
        const refused = await call(coverage.foreign(b.ids))
        expect(refused.isError, name).toBe(true)
        expect(refused, name).toEqual(await call(coverage.foreign(NOWHERE)))
      }
      expect(await snapshotOfB()).toBe(before)
    } finally {
      await client.close()
    }
  })

  it('ORG-01 o aplicativo autorizado é da organização de quem autorizou', async () => {
    const [grant] = (
      await ctx.db.execute<{ organization_id: string }>(
        `select organization_id from oauth_grants where organization_id <> '${b.organizationId}'`,
      )
    ).rows
    const [connection] = await ctx.db.select().from(connections)
    expect(grant?.organization_id).toBe(connection?.organizationId)
  })
})

it('sem login, nenhuma rota de organização responde', async () => {
  for (const [route] of foreignRoutes) {
    const [method = ''] = route.split(' ')
    const coverage = ROUTES[route]
    if (!coverage || !('foreign' in coverage)) continue
    const [call] = coverage.foreign(b.ids, own)
    const verb = method.toLowerCase() as 'get'
    const response = await request(ctx.app.getHttpServer())
      [verb](call?.path as string)
      .send(call?.body as object)
    expect(response.status, route).toBe(401)
  }
})

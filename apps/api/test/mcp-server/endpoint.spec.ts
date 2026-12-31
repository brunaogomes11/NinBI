import { eq } from 'drizzle-orm'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { memberships, users } from '../../src/database/schema'
import { connectMcp, createOAuthApp, tokensFor } from '../oauth/oauth-support'
import { signInAs } from '../support/sign-in'

type Ctx = Awaited<ReturnType<typeof createOAuthApp>>

const initialize = {
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'teste', version: '1' },
  },
}

async function rawCall(
  ctx: Ctx,
  token: string | null,
  headers: Record<string, string> = {},
) {
  const req = request(ctx.app.getHttpServer())
    .post('/mcp')
    .set('Accept', 'application/json, text/event-stream')
    .set('Content-Type', 'application/json')
  if (token) req.set('Authorization', `Bearer ${token}`)
  for (const [name, value] of Object.entries(headers)) req.set(name, value)
  return req.send(initialize)
}

describe('/mcp', () => {
  let ctx: Ctx
  beforeAll(async () => {
    ctx = await createOAuthApp()
  })
  afterAll(async () => {
    await ctx.close()
  })

  it('MCPS-01 sem token responde 401 com WWW-Authenticate apontando os metadados', async () => {
    const res = await rawCall(ctx, null)
    expect(res.status).toBe(401)
    expect(res.headers['www-authenticate']).toContain('Bearer')
    expect(res.headers['www-authenticate']).toContain(
      `resource_metadata="${ctx.baseUrl}/.well-known/oauth-protected-resource/mcp"`,
    )
    const invalid = await rawCall(ctx, 'token-inventado')
    expect(invalid.status).toBe(401)
    expect(invalid.headers['www-authenticate']).toContain('invalid_token')
    // Cabeçalho HTTP só leva ASCII; acento chegaria corrompido ao cliente.
    expect(invalid.headers['www-authenticate']).toMatch(/^[\x20-\x7e]+$/)
  })

  it('MCPS-01 com token o initialize e o tools/list respondem pelo cliente MCP real', async () => {
    const { accessToken } = await tokensFor(ctx, 'ADMIN', 'admin-lista@x.com')
    const client = await connectMcp(ctx.resource, accessToken)
    expect(client.getServerVersion()?.name).toBe('ninbi')
    const names = (await client.listTools()).tools
      .map((tool) => tool.name)
      .sort()
    expect(names).toEqual([
      'create_connection',
      'create_dashboard',
      'edit_dashboard',
      'get_connection_schema',
      'get_dashboard',
      'list_connections',
      'list_dashboards',
      'test_connection',
    ])
    await client.close()
  })

  it('MCPS-12 MCPS-13 cada papel só vê as ferramentas que pode usar', async () => {
    const editor = await tokensFor(ctx, 'EDITOR', 'editor-lista@x.com')
    const editorClient = await connectMcp(ctx.resource, editor.accessToken)
    expect(
      (await editorClient.listTools()).tools.map((t) => t.name).sort(),
    ).toEqual([
      'create_dashboard',
      'edit_dashboard',
      'get_connection_schema',
      'get_dashboard',
      'list_connections',
      'list_dashboards',
    ])
    await editorClient.close()

    const viewer = await tokensFor(ctx, 'VIEWER', 'viewer-lista@x.com')
    const viewerClient = await connectMcp(ctx.resource, viewer.accessToken)
    expect(
      (await viewerClient.listTools()).tools.map((t) => t.name).sort(),
    ).toEqual(['get_dashboard', 'list_dashboards'])
    await viewerClient.close()
  })

  it('MCPS-06 token emitido para outro recurso é recusado', async () => {
    const { accessToken } = await tokensFor(ctx, 'EDITOR', 'recurso@x.com')
    const original = ctx.config.publicUrl
    ctx.config.publicUrl = 'http://outro-ninbi.test'
    try {
      // O Origin ausente e o recurso esperado agora são do "outro" NinBI.
      const res = await rawCall(ctx, accessToken)
      expect(res.status).toBe(401)
    } finally {
      ctx.config.publicUrl = original
    }
  })

  it('MCPS-07 token vencido, de usuário desativado ou com senha provisória é recusado', async () => {
    const expired = await tokensFor(ctx, 'EDITOR', 'vence@x.com')
    expect((await rawCall(ctx, expired.accessToken)).status).toBe(200)

    const disabled = await tokensFor(ctx, 'EDITOR', 'desligado@x.com')
    await ctx.db
      .update(memberships)
      .set({ status: 'DISABLED' })
      .where(eq(memberships.userId, disabled.user.id))
    expect((await rawCall(ctx, disabled.accessToken)).status).toBe(401)

    const temporary = await tokensFor(ctx, 'EDITOR', 'temporaria@x.com')
    await ctx.db
      .update(users)
      .set({ mustChangePassword: true })
      .where(eq(users.id, temporary.user.id))
    expect((await rawCall(ctx, temporary.accessToken)).status).toBe(401)

    ctx.clock.advance(60 * 60 * 1000)
    expect((await rawCall(ctx, expired.accessToken)).status).toBe(401)
  })

  it('MCPS-07 trocar a própria senha revoga os aplicativos; o de outro usuário continua', async () => {
    const owner = await tokensFor(ctx, 'EDITOR', 'troca-senha@x.com')
    const other = await tokensFor(ctx, 'EDITOR', 'nao-troca@x.com')
    expect((await rawCall(ctx, owner.accessToken)).status).toBe(200)
    const changed = await owner.agent.post('/api/auth/password').send({
      currentPassword: 'senha-correta-123',
      newPassword: 'Senha-nova-456',
    })
    expect(changed.status).toBeLessThan(300)
    expect((await rawCall(ctx, owner.accessToken)).status).toBe(401)
    const refresh = await request(ctx.app.getHttpServer())
      .post('/api/oauth/token')
      .type('form')
      .send({
        grant_type: 'refresh_token',
        refresh_token: owner.refreshToken,
        client_id: owner.clientId,
      })
    expect(refresh.status).toBe(400)
    expect((await owner.agent.get('/api/oauth/grants')).body).toEqual([])
    expect((await rawCall(ctx, other.accessToken)).status).toBe(200)
  })

  it('MCPS-07 senha errada na troca não revoga nada', async () => {
    const owner = await tokensFor(ctx, 'EDITOR', 'erra-senha@x.com')
    const wrong = await owner.agent
      .post('/api/auth/password')
      .send({ currentPassword: 'nao-e-essa', newPassword: 'Senha-nova-456' })
    expect(wrong.status).toBe(400)
    expect((await rawCall(ctx, owner.accessToken)).status).toBe(200)
  })

  it('MCPS-07 a senha provisória do Admin revoga os aplicativos, que não voltam depois da nova senha', async () => {
    const owner = await tokensFor(ctx, 'EDITOR', 'provisoria-mcp@x.com')
    const { agent: admin } = await signInAs(
      ctx.app,
      ctx.db,
      'ADMIN',
      'admin-senha@x.com',
    )
    const reset = await admin
      .post(`/api/users/${owner.user.id}/reset-password`)
      .send({ temporaryPassword: 'Provisoria-789' })
    expect(reset.status).toBeLessThan(300)
    // Volta a valer a senha nova, e o token antigo continua recusado.
    await ctx.db
      .update(users)
      .set({ mustChangePassword: false })
      .where(eq(users.id, owner.user.id))
    expect((await rawCall(ctx, owner.accessToken)).status).toBe(401)
  })

  it('MCPS-07 rebaixar o papel vale na chamada seguinte', async () => {
    const admin = await tokensFor(ctx, 'ADMIN', 'rebaixa@x.com')
    await ctx.db
      .update(memberships)
      .set({ role: 'VIEWER' })
      .where(eq(memberships.userId, admin.user.id))
    const client = await connectMcp(ctx.resource, admin.accessToken)
    const names = (await client.listTools()).tools.map((t) => t.name)
    expect(names).not.toContain('create_connection')
    expect(names).not.toContain('list_connections')
    await client.close()
  })

  it('corpo até 1 MB passa; acima disso responde 413 em JSON-RPC, não 500', async () => {
    const { accessToken } = await tokensFor(ctx, 'EDITOR', 'corpo@x.com')
    const send = (padding: number, path = '/mcp') =>
      request(ctx.app.getHttpServer())
        .post(path)
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Accept', 'application/json, text/event-stream')
        .set('Content-Type', 'application/json')
        .send({
          ...initialize,
          params: {
            ...initialize.params,
            clientInfo: { name: 'x'.repeat(padding), version: '1' },
          },
        })
    expect((await send(150 * 1024)).status).toBe(200)
    // O Express também leva /mcp/ e /MCP ao controller: o limite vale igual.
    for (const path of ['/mcp/', '/MCP']) {
      expect((await send(150 * 1024, path)).status, path).toBe(200)
    }
    const tooLarge = await send(1024 * 1024 + 10)
    expect(tooLarge.status).toBe(413)
    expect(tooLarge.body).toMatchObject({
      jsonrpc: '2.0',
      error: { code: -32600 },
    })
    const broken = await request(ctx.app.getHttpServer())
      .post('/mcp')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Content-Type', 'application/json')
      .send('{"jsonrpc":')
    expect(broken.status).toBe(400)
    expect(broken.body.error.code).toBe(-32700)
  })

  it('recusa Origin de outro site e não aceita GET', async () => {
    const { accessToken } = await tokensFor(ctx, 'EDITOR', 'origin@x.com')
    const foreign = await rawCall(ctx, accessToken, {
      Origin: 'https://atacante.com',
    })
    expect(foreign.status).toBe(403)
    const own = await rawCall(ctx, accessToken, { Origin: ctx.baseUrl })
    expect(own.status).toBe(200)
    const get = await request(ctx.app.getHttpServer())
      .get('/mcp')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Accept', 'text/event-stream')
    expect(get.status).toBe(405)
  })
})

describe('aplicativos autorizados', () => {
  let ctx: Ctx
  beforeAll(async () => {
    ctx = await createOAuthApp()
  })
  afterAll(async () => {
    await ctx.close()
  })

  it('MCPS-08 o usuário vê e revoga os seus; revogar corta o acesso na chamada seguinte', async () => {
    const editor = await tokensFor(ctx, 'EDITOR', 'apps@x.com')
    const other = await tokensFor(ctx, 'EDITOR', 'apps-outro@x.com')
    const list = await editor.agent.get('/api/oauth/grants')
    expect(list.status).toBe(200)
    expect(list.body).toHaveLength(1)
    expect(list.body[0]).toMatchObject({
      clientId: editor.clientId,
      clientName: 'Cliente de teste',
      userId: editor.user.id,
      userName: 'apps@x.com',
      lastUsedAt: null,
    })

    // Usar o token registra o último uso.
    expect((await rawCall(ctx, editor.accessToken)).status).toBe(200)
    const used = await editor.agent.get('/api/oauth/grants')
    expect(used.body[0].lastUsedAt).not.toBeNull()

    // Grant de outro usuário aparece como inexistente.
    const [otherGrant] = (await other.agent.get('/api/oauth/grants')).body
    const foreign = await editor.agent.delete(
      `/api/oauth/grants/${otherGrant.id}`,
    )
    expect(foreign.status).toBe(404)
    expect(foreign.body.code).toBe('OAUTH_GRANT_NOT_FOUND')

    const revoke = await editor.agent.delete(
      `/api/oauth/grants/${list.body[0].id}`,
    )
    expect(revoke.status).toBe(204)
    expect((await editor.agent.get('/api/oauth/grants')).body).toEqual([])
    expect((await rawCall(ctx, editor.accessToken)).status).toBe(401)
    const refresh = await request(ctx.app.getHttpServer())
      .post('/api/oauth/token')
      .type('form')
      .send({
        grant_type: 'refresh_token',
        refresh_token: editor.refreshToken,
        client_id: editor.clientId,
      })
    expect(refresh.status).toBe(400)
    // O do outro usuário continua valendo.
    expect((await rawCall(ctx, other.accessToken)).status).toBe(200)
  })

  it('MCPS-08 o Admin vê e revoga os de todos; o Editor não lista todos', async () => {
    const editor = await tokensFor(ctx, 'EDITOR', 'apps-ed@x.com')
    const { agent: admin } = await signInAs(
      ctx.app,
      ctx.db,
      'ADMIN',
      'apps-admin@x.com',
    )
    const all = await admin.get('/api/oauth/grants?all=1')
    expect(all.status).toBe(200)
    const mine = all.body.find(
      (grant: { userId: string }) => grant.userId === editor.user.id,
    )
    expect(mine.userName).toBe('apps-ed@x.com')
    expect((await editor.agent.get('/api/oauth/grants?all=1')).status).toBe(403)
    expect((await admin.delete(`/api/oauth/grants/${mine.id}`)).status).toBe(
      204,
    )
    expect((await rawCall(ctx, editor.accessToken)).status).toBe(401)
  })

  it('a URL do MCP para copiar', async () => {
    const { agent } = await signInAs(ctx.app, ctx.db, 'VIEWER', 'url@x.com')
    const info = await agent.get('/api/oauth/mcp-info')
    expect(info.body).toEqual({ enabled: true, url: ctx.resource })
  })
})

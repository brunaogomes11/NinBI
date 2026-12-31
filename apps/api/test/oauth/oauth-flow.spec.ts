import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  memberships,
  oauthClients,
  oauthCodes,
  oauthGrants,
  oauthTokens,
} from '../../src/database/schema'
import { createUser } from '../factories'
import { signInAs } from '../support/sign-in'
import {
  authorize,
  authorizeParams,
  createOAuthApp,
  exchangeCode,
  pkce,
  REDIRECT_URI,
  registerClient,
  tokensFor,
} from './oauth-support'

type Ctx = Awaited<ReturnType<typeof createOAuthApp>>

describe('metadados e registro', () => {
  let ctx: Ctx
  let dir: string
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'ninbi-web-'))
    writeFileSync(
      join(dir, 'index.html'),
      '<!doctype html><title>NinBI</title>',
    )
    process.env.WEB_DIST_DIR = dir
    ctx = await createOAuthApp()
  })
  afterAll(async () => {
    await ctx.close()
    delete process.env.WEB_DIST_DIR
    rmSync(dir, { recursive: true, force: true })
  })

  it('MCPS-02 publica os metadados do recurso e do servidor de autorização em JSON, fora do SPA', async () => {
    const http = request(ctx.app.getHttpServer())
    const resource = await http.get('/.well-known/oauth-protected-resource/mcp')
    expect(resource.status).toBe(200)
    expect(resource.headers['content-type']).toContain('application/json')
    expect(resource.body).toMatchObject({
      resource: ctx.resource,
      authorization_servers: [ctx.baseUrl],
      scopes_supported: ['ninbi'],
    })
    const root = await http.get('/.well-known/oauth-protected-resource')
    expect(root.body.resource).toBe(ctx.resource)

    const server = await http.get('/.well-known/oauth-authorization-server')
    expect(server.status).toBe(200)
    expect(server.body).toMatchObject({
      issuer: ctx.baseUrl,
      authorization_endpoint: `${ctx.baseUrl}/oauth/autorizar`,
      token_endpoint: `${ctx.baseUrl}/api/oauth/token`,
      registration_endpoint: `${ctx.baseUrl}/api/oauth/register`,
      revocation_endpoint: `${ctx.baseUrl}/api/oauth/revoke`,
      code_challenge_methods_supported: ['S256'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none'],
      client_id_metadata_document_supported: true,
    })
    expect(server.headers['access-control-allow-origin']).toBe('*')

    // O SPA continua servindo as demais rotas, inclusive a página de consentimento.
    const page = await http.get('/oauth/autorizar?client_id=x')
    expect(page.text).toContain('<title>NinBI</title>')
  })

  it('MCPS-02 o registro dinâmico devolve um client_id público', async () => {
    const res = await request(ctx.app.getHttpServer())
      .post('/api/oauth/register')
      .send({
        client_name: 'Claude Code',
        redirect_uris: [REDIRECT_URI],
        grant_types: ['authorization_code', 'refresh_token'],
        token_endpoint_auth_method: 'client_secret_post',
      })
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({
      client_name: 'Claude Code',
      redirect_uris: [REDIRECT_URI],
      token_endpoint_auth_method: 'none',
    })
    expect(res.body.client_id).toMatch(/^[0-9a-f-]{36}$/)
    expect(res.body.client_secret).toBeUndefined()
  })

  it('MCPS-05 recusa registro sem redirect válido ou com grant desconhecido', async () => {
    const http = request(ctx.app.getHttpServer())
    for (const body of [
      {},
      { redirect_uris: [] },
      { redirect_uris: ['http://exemplo.com/cb'] },
      { redirect_uris: ['https://exemplo.com/cb#frag'] },
    ]) {
      const res = await http.post('/api/oauth/register').send(body)
      expect(res.status).toBe(400)
      expect(res.body.error).toBe('invalid_redirect_uri')
    }
    const grant = await http.post('/api/oauth/register').send({
      redirect_uris: [REDIRECT_URI],
      grant_types: ['client_credentials'],
    })
    expect(grant.status).toBe(400)
    expect(grant.body.error).toBe('invalid_client_metadata')
  })
})

describe('autorização e tokens', () => {
  let ctx: Ctx
  beforeAll(async () => {
    ctx = await createOAuthApp()
  })
  afterAll(async () => {
    await ctx.close()
  })

  it('MCPS-03 sem sessão a autorização pede login; com sessão mostra o aplicativo e o usuário', async () => {
    const clientId = await registerClient(ctx.app, { client_name: 'Cursor' })
    const { challenge } = pkce()
    const params = authorizeParams(clientId, challenge)
    const anonymous = await request(ctx.app.getHttpServer())
      .get('/api/oauth/authorize/info')
      .query(params)
    expect(anonymous.status).toBe(401)

    const { agent } = await signInAs(ctx.app, ctx.db, 'EDITOR', 'info@x.com')
    const info = await agent.get('/api/oauth/authorize/info').query(params)
    expect(info.status).toBe(200)
    expect(info.body).toEqual({
      clientId,
      clientName: 'Cursor',
      redirectOrigin: 'http://127.0.0.1:33418',
      userName: 'info@x.com',
      role: 'EDITOR',
    })
  })

  it('MCPS-04 o código vira access de 1 h e refresh que gira', async () => {
    const { refreshToken, clientId } = await tokensFor(
      ctx,
      'EDITOR',
      'gira@x.com',
    )
    const http = request(ctx.app.getHttpServer())
    const first = await http.post('/api/oauth/token').type('form').send({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
    })
    expect(first.status).toBe(200)
    expect(first.body).toMatchObject({
      token_type: 'Bearer',
      expires_in: 3600,
      scope: 'ninbi',
    })
    expect(first.headers['cache-control']).toBe('no-store')
    expect(first.body.refresh_token).not.toBe(refreshToken)

    // Reusar o refresh girado revoga o grant inteiro, inclusive o refresh novo.
    const reuse = await http.post('/api/oauth/token').type('form').send({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
    })
    expect(reuse.status).toBe(400)
    expect(reuse.body.error).toBe('invalid_grant')
    const after = await http.post('/api/oauth/token').type('form').send({
      grant_type: 'refresh_token',
      refresh_token: first.body.refresh_token,
      client_id: clientId,
    })
    expect(after.status).toBe(400)
  })

  it('MCPS-05 recusar redireciona com access_denied e não cria grant', async () => {
    const { user, agent } = await signInAs(
      ctx.app,
      ctx.db,
      'EDITOR',
      'recusa@x.com',
    )
    const clientId = await registerClient(ctx.app)
    const res = await agent.post('/api/oauth/authorize').send({
      ...authorizeParams(clientId, pkce().challenge),
      decision: 'deny',
    })
    expect(res.status).toBe(200)
    const url = new URL(res.body.redirectUrl)
    expect(url.searchParams.get('error')).toBe('access_denied')
    expect(url.searchParams.get('state')).toBe('estado-123')
    expect(url.searchParams.get('code')).toBeNull()
    const grants = await ctx.db
      .select()
      .from(oauthGrants)
      .where(eq(oauthGrants.userId, user.id))
    expect(grants).toEqual([])
  })

  it('MCPS-05 cliente desconhecido, redirect divergente e outro recurso não redirecionam', async () => {
    const { agent } = await signInAs(
      ctx.app,
      ctx.db,
      'EDITOR',
      'invalido@x.com',
    )
    const clientId = await registerClient(ctx.app)
    const { challenge } = pkce()
    for (const params of [
      authorizeParams('00000000-0000-4000-8000-000000000000', challenge),
      authorizeParams(clientId, challenge, {
        redirect_uri: 'https://atacante.com/cb',
      }),
      authorizeParams(clientId, challenge, {
        resource: 'https://outro.com/mcp',
      }),
    ]) {
      const res = await agent
        .post('/api/oauth/authorize')
        .send({ ...params, decision: 'allow' })
      expect(res.status).toBe(400)
      expect(res.body.redirectUrl).toBeUndefined()
    }
    const plain = await agent.post('/api/oauth/authorize').send({
      ...authorizeParams(clientId, challenge),
      code_challenge_method: 'plain',
      decision: 'allow',
    })
    expect(plain.status).toBe(400)
  })

  it('MCPS-05 verifier errado, redirect diferente, outro cliente, outro recurso e código vencido não emitem token', async () => {
    const { agent } = await signInAs(ctx.app, ctx.db, 'EDITOR', 'troca@x.com')
    const clientId = await registerClient(ctx.app)
    const otherClient = await registerClient(ctx.app)
    const cases: [Record<string, string>, string][] = [
      [{ verifier: pkce().verifier }, 'invalid_grant'],
      [{ redirectUri: 'http://127.0.0.1:33418/outro' }, 'invalid_grant'],
      [{ clientId: otherClient }, 'invalid_grant'],
      [{ resource: 'https://outro.com/mcp' }, 'invalid_target'],
    ]
    for (const [override, error] of cases) {
      const { verifier, challenge } = pkce()
      const code = await authorize(agent, authorizeParams(clientId, challenge))
      const res = await exchangeCode(ctx.app, {
        code,
        clientId,
        verifier,
        ...override,
      })
      expect(res.status, JSON.stringify(override)).toBe(400)
      expect(res.body.error).toBe(error)
      expect(res.body.access_token).toBeUndefined()
    }

    const { verifier, challenge } = pkce()
    const code = await authorize(agent, authorizeParams(clientId, challenge))
    ctx.clock.advance(61_000)
    const late = await exchangeCode(ctx.app, { code, clientId, verifier })
    expect(late.status).toBe(400)
    expect(late.body.error).toBe('invalid_grant')
  })

  it('MCPS-05 reusar o código revoga o grant e os tokens já emitidos', async () => {
    const { agent } = await signInAs(ctx.app, ctx.db, 'EDITOR', 'reuso@x.com')
    const clientId = await registerClient(ctx.app)
    const { verifier, challenge } = pkce()
    const code = await authorize(agent, authorizeParams(clientId, challenge))
    const first = await exchangeCode(ctx.app, { code, clientId, verifier })
    expect(first.status).toBe(200)
    const second = await exchangeCode(ctx.app, { code, clientId, verifier })
    expect(second.status).toBe(400)
    expect(second.body.error).toBe('invalid_grant')
    const refresh = await request(ctx.app.getHttpServer())
      .post('/api/oauth/token')
      .type('form')
      .send({
        grant_type: 'refresh_token',
        refresh_token: first.body.refresh_token,
        client_id: clientId,
      })
    expect(refresh.status).toBe(400)
  })

  it('MCPS-03 senha provisória não autoriza', async () => {
    await createUser(ctx.db, {
      email: 'provisoria@x.com',
      role: 'EDITOR',
      mustChangePassword: true,
    })
    const agent = request.agent(ctx.app.getHttpServer())
    await agent
      .post('/api/auth/login')
      .send({ email: 'provisoria@x.com', password: 'senha-correta-123' })
    const clientId = await registerClient(ctx.app)
    const res = await agent.post('/api/oauth/authorize').send({
      ...authorizeParams(clientId, pkce().challenge),
      decision: 'allow',
    })
    expect(res.status).toBe(403)
    expect(res.body.code).toBe('PASSWORD_CHANGE_REQUIRED')
  })

  it('grant_type desconhecido e revogação de token inexistente', async () => {
    const http = request(ctx.app.getHttpServer())
    const unknown = await http
      .post('/api/oauth/token')
      .type('form')
      .send({ grant_type: 'password' })
    expect(unknown.status).toBe(400)
    expect(unknown.body.error).toBe('unsupported_grant_type')
    const revoke = await http
      .post('/api/oauth/revoke')
      .type('form')
      .send({ token: 'nao-existe' })
    expect(revoke.status).toBe(200)
  })

  it('MCPS-07 revogar o refresh pelo RFC 7009 revoga o grant', async () => {
    const { refreshToken, user } = await tokensFor(
      ctx,
      'EDITOR',
      'rfc7009@x.com',
    )
    const res = await request(ctx.app.getHttpServer())
      .post('/api/oauth/revoke')
      .type('form')
      .send({ token: refreshToken })
    expect(res.status).toBe(200)
    const [grant] = await ctx.db
      .select()
      .from(oauthGrants)
      .where(eq(oauthGrants.userId, user.id))
    expect(grant?.revokedAt).not.toBeNull()
    const tokens = await ctx.db
      .select()
      .from(oauthTokens)
      .where(eq(oauthTokens.grantId, grant?.id as string))
    expect(tokens).toEqual([])
  })

  it('MCPS-07 desativar o usuário revoga os aplicativos dele', async () => {
    const { user } = await tokensFor(ctx, 'EDITOR', 'desativa@x.com')
    const { agent: admin } = await signInAs(
      ctx.app,
      ctx.db,
      'ADMIN',
      'admin-desativa@x.com',
    )
    const res = await admin.post(`/api/users/${user.id}/deactivate`)
    expect([200, 201]).toContain(res.status)
    const [row] = await ctx.db
      .select()
      .from(memberships)
      .where(eq(memberships.userId, user.id))
    expect(row?.status).toBe('DISABLED')
    const [grant] = await ctx.db
      .select()
      .from(oauthGrants)
      .where(eq(oauthGrants.userId, user.id))
    expect(grant?.revokedAt).not.toBeNull()
  })
})

describe('Client ID Metadata Document', () => {
  let ctx: Ctx
  beforeAll(async () => {
    ctx = await createOAuthApp()
  })
  afterAll(async () => {
    await ctx.close()
  })
  afterEach(() => {
    ctx.cimd.documents.clear()
    ctx.cimd.calls.length = 0
  })

  const CLIENT = 'https://app.exemplo.com/oauth/client.json'

  it('MCPS-02 um client_id https é buscado, validado e guardado em cache por 24 h', async () => {
    ctx.cimd.documents.set(CLIENT, {
      client_id: CLIENT,
      client_name: 'App Exemplo',
      redirect_uris: [REDIRECT_URI],
    })
    const { agent } = await signInAs(ctx.app, ctx.db, 'EDITOR', 'cimd@x.com')
    const params = authorizeParams(CLIENT, pkce().challenge)
    const info = await agent.get('/api/oauth/authorize/info').query(params)
    expect(info.status).toBe(200)
    expect(info.body.clientName).toBe('App Exemplo')
    await agent.get('/api/oauth/authorize/info').query(params)
    expect(ctx.cimd.calls).toEqual([CLIENT])
    ctx.clock.advance(24 * 60 * 60 * 1000)
    await agent.get('/api/oauth/authorize/info').query(params)
    expect(ctx.cimd.calls).toEqual([CLIENT, CLIENT])
  })

  it('MCPS-05 documento com outro client_id, sem redirect ou inacessível é recusado', async () => {
    const { agent } = await signInAs(ctx.app, ctx.db, 'EDITOR', 'cimd2@x.com')
    const other = 'https://app.exemplo.com/outro.json'
    ctx.cimd.documents.set(other, {
      client_id: 'https://atacante.com/x.json',
      redirect_uris: [REDIRECT_URI],
    })
    const sem = 'https://app.exemplo.com/sem.json'
    ctx.cimd.documents.set(sem, { client_id: sem, redirect_uris: [] })
    for (const id of [
      other,
      sem,
      'https://app.exemplo.com/inexistente.json',
      'http://app.exemplo.com/x.json',
    ]) {
      const res = await agent
        .get('/api/oauth/authorize/info')
        .query(authorizeParams(id, pkce().challenge))
      expect(res.status, id).toBe(400)
    }
  })
})

describe('MCP desligado', () => {
  let ctx: Ctx
  beforeAll(async () => {
    ctx = await createOAuthApp({ publicUrl: null })
  })
  afterAll(async () => {
    await ctx.close()
  })

  it('sem NINBI_PUBLIC_URL os metadados, o registro, o token e o /mcp respondem 404', async () => {
    const http = request(ctx.app.getHttpServer())
    expect(
      (await http.get('/.well-known/oauth-authorization-server')).status,
    ).toBe(404)
    expect(
      (await http.get('/.well-known/oauth-protected-resource/mcp')).status,
    ).toBe(404)
    expect(
      (
        await http
          .post('/api/oauth/register')
          .send({ redirect_uris: [REDIRECT_URI] })
      ).status,
    ).toBe(404)
    expect(
      (
        await http
          .post('/api/oauth/token')
          .type('form')
          .send({ grant_type: 'refresh_token' })
      ).status,
    ).toBe(404)
    expect((await http.post('/mcp').send({})).status).toBe(404)
    const { agent } = await signInAs(ctx.app, ctx.db, 'EDITOR')
    const info = await agent.get('/api/oauth/mcp-info')
    expect(info.body).toEqual({ enabled: false, url: null })
  })
})

describe('limpeza de tokens e códigos vencidos', () => {
  let ctx: Ctx
  beforeAll(async () => {
    ctx = await createOAuthApp()
  })
  afterAll(async () => {
    await ctx.close()
  })

  it('uma emissão depois do intervalo apaga tokens e códigos vencidos; revogar apaga os códigos do grant', async () => {
    const first = await tokensFor(ctx, 'EDITOR', 'limpeza@x.com')
    const [firstGrant] = (await first.agent.get('/api/oauth/grants')).body
    // Código emitido e nunca trocado: vence em 60 s.
    const clientId = await registerClient(ctx.app)
    await authorize(first.agent, authorizeParams(clientId, pkce().challenge))
    expect((await ctx.db.select().from(oauthCodes)).length).toBeGreaterThan(0)

    // Passado o refresh de 30 dias, a próxima emissão limpa o que venceu.
    ctx.clock.advance(31 * 24 * 60 * 60 * 1000)
    await tokensFor(ctx, 'EDITOR', 'limpeza-2@x.com')
    const left = await ctx.db.select().from(oauthTokens)
    expect(left.every((row) => row.expiresAt > ctx.clock.now())).toBe(true)
    expect(left.some((row) => row.grantId === firstGrant.id)).toBe(false)
    const codes = await ctx.db.select().from(oauthCodes)
    expect(codes.every((row) => row.expiresAt > ctx.clock.now())).toBe(true)

    // Revogar o grant leva junto o código ainda válido dele.
    const second = await tokensFor(ctx, 'EDITOR', 'limpeza-3@x.com')
    const pendingClient = await registerClient(ctx.app)
    await authorize(
      second.agent,
      authorizeParams(pendingClient, pkce().challenge),
    )
    const [grant] = (await second.agent.get('/api/oauth/grants')).body
    await second.agent.delete(`/api/oauth/grants/${grant.id}`)
    const codesLeft = await ctx.db.select().from(oauthCodes)
    expect(codesLeft.some((row) => row.grantId === grant.id)).toBe(false)
  })

  it('cliente registrado e nunca autorizado some depois de uma semana; o autorizado fica', async () => {
    const authorized = await tokensFor(ctx, 'EDITOR', 'cliente-usado@x.com')
    const unused = await registerClient(ctx.app)
    // Seis dias depois ainda existe: a pessoa pode autorizar mais tarde.
    ctx.clock.advance(6 * 24 * 60 * 60 * 1000)
    await registerClient(ctx.app)
    let ids = (await ctx.db.select().from(oauthClients)).map((row) => row.id)
    expect(ids).toContain(unused)
    // Passada a semana (e a hora entre duas limpezas), o próximo registro apaga.
    ctx.clock.advance(2 * 24 * 60 * 60 * 1000)
    const fresh = await registerClient(ctx.app)
    ids = (await ctx.db.select().from(oauthClients)).map((row) => row.id)
    expect(ids).not.toContain(unused)
    expect(ids).toContain(authorized.clientId)
    expect(ids).toContain(fresh)
  })
})

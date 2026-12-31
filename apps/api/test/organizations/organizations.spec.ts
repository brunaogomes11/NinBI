import { randomUUID } from 'node:crypto'
import { ORGANIZATION_HEADER } from '@ninbi/contracts'
import { and, eq } from 'drizzle-orm'
import { afterEach, describe, expect, it } from 'vitest'
import { CryptoService } from '../../src/crypto/crypto.service'
import { memberships, organizations } from '../../src/database/schema'
import { MAX_ORGANIZATIONS_PER_USER } from '../../src/organizations/organizations.service'
import { TEST_ORGANIZATION, TEST_ORGANIZATION_ID } from '../db'
import { createConnection } from '../factories'
import { createTestApp } from '../harness'
import {
  authorizeParams,
  connectMcp,
  createOAuthApp,
  exchangeCode,
  pkce,
  registerClient,
  toolJson,
} from '../oauth/oauth-support'
import { signInAs } from '../support/sign-in'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
})

async function setup() {
  const test = await createTestApp({ defaultOrganization: false })
  close = test.close
  const { agent, user } = await signInAs(test.app, test.db, 'EDITOR')
  const listIn = (organizationId: string) =>
    agent.get('/api/connections').set(ORGANIZATION_HEADER, organizationId)
  return { ...test, agent, user, listIn }
}

const NOT_FOUND = {
  code: 'ORGANIZATION_NOT_FOUND',
  message: 'Organização não encontrada',
}

describe('organização da requisição', () => {
  it('TROCA-04 sem cabeçalho, com id inválido, inexistente ou de que a pessoa não é membro, a resposta é a mesma', async () => {
    const test = await setup()
    const [foreign] = await test.db
      .insert(organizations)
      .values({ name: 'Alheia', slug: 'alheia' })
      .returning()
    const absent = await test.agent.get('/api/connections')
    expect(absent.status).toBe(404)
    expect(absent.body).toEqual(NOT_FOUND)
    for (const id of ['', 'x', randomUUID(), foreign?.id as string]) {
      const response = await test.listIn(id)
      expect(response.status, id).toBe(404)
      expect(response.body, id).toEqual(NOT_FOUND)
    }
    expect((await test.listIn(TEST_ORGANIZATION_ID)).status).toBe(200)
  })

  it.each(['DISABLED', 'PENDING'] as const)(
    'TROCA-04 a participação %s não dá acesso nem aparece na sessão',
    async (status) => {
      const test = await setup()
      await test.db
        .update(memberships)
        .set({ status })
        .where(eq(memberships.userId, test.user.id))
      expect((await test.listIn(TEST_ORGANIZATION_ID)).body).toEqual(NOT_FOUND)
      const me = await test.agent.get('/api/auth/me')
      expect(me.body.organizations).toEqual([])
    },
  )

  it('TROCA-03 a mesma sessão age em duas organizações, cada requisição só na sua e com o papel dela', async () => {
    const test = await setup()
    const created = await test.agent
      .post('/api/organizations')
      .send({ name: 'Segunda' })
    expect(created.status).toBe(201)
    const second = created.body.id as string
    await createConnection(test.db, test.app.get(CryptoService), {
      name: 'Da primeira',
    })
    const create = (organizationId: string) =>
      test.agent
        .post('/api/connections')
        .set(ORGANIZATION_HEADER, organizationId)
        .send({
          type: 'NEO4J',
          name: 'Da segunda',
          uri: 'neo4j://h:7687',
          username: 'u',
          password: 'p',
        })
    // Editor na primeira, Admin na segunda.
    const [inFirst, inSecond] = await Promise.all([
      create(TEST_ORGANIZATION_ID),
      create(second),
    ])
    expect(inFirst.status).toBe(403)
    expect(inSecond.status).toBe(201)
    const [first, other] = await Promise.all([
      test.listIn(TEST_ORGANIZATION_ID),
      test.listIn(second),
    ])
    const names = (body: { name: string }[]) => body.map((item) => item.name)
    expect(names(first.body)).toEqual(['Da primeira'])
    expect(names(other.body)).toEqual(['Da segunda'])
  })
})

describe('nova organização', () => {
  it('TROCA-05 cria com a pessoa como Admin e aparece na sessão', async () => {
    const test = await setup()
    const response = await test.agent
      .post('/api/organizations')
      .send({ name: '  Café & Cia. ' })
    expect(response.status).toBe(201)
    expect(response.body).toEqual({
      id: expect.any(String),
      name: 'Café & Cia.',
      slug: 'cafe-cia',
      role: 'ADMIN',
    })
    const me = await test.agent.get('/api/auth/me')
    expect(me.body.organizations).toHaveLength(2)
    expect(me.body.organizations).toEqual(
      expect.arrayContaining([
        response.body,
        { ...TEST_ORGANIZATION, role: 'EDITOR' },
      ]),
    )
  })

  it('TROCA-05 nome repetido ganha outro endereço', async () => {
    const test = await setup()
    const create = () =>
      test.agent.post('/api/organizations').send({ name: 'Acme' })
    expect((await create()).body.slug).toBe('acme')
    expect((await create()).body.slug).toMatch(/^acme-\d{4,6}$/)
  })

  it.each(['', '   ', 'a'.repeat(81)])(
    'TROCA-05 recusa o nome "%s"',
    async (name) => {
      const test = await setup()
      const response = await test.agent
        .post('/api/organizations')
        .send({ name })
      expect(response.status).toBe(400)
      expect(response.body.fieldErrors).toEqual({
        name: 'Informe um nome de 1 a 80 caracteres',
      })
    },
  )

  it('TROCA-05 para em 3 criadas, mesmo com pedidos simultâneos; ser membro não conta', async () => {
    const test = await setup()
    const results = await Promise.all(
      ['A', 'B', 'C', 'D', 'E'].map((name) =>
        test.agent.post('/api/organizations').send({ name }),
      ),
    )
    expect(results.map((item) => item.status).sort()).toEqual([
      201, 201, 201, 409, 409,
    ])
    const refused = results.find((item) => item.status === 409)
    expect(refused?.body).toEqual({
      code: 'ORGANIZATION_LIMIT_REACHED',
      message: 'Cada pessoa pode criar até 3 organizações',
    })
    const rows = await test.db
      .select()
      .from(memberships)
      .where(eq(memberships.userId, test.user.id))
    expect(rows).toHaveLength(4)
  })

  it('TROCA-05 o limite vem da configuração do servidor', async () => {
    const test = await createTestApp({
      overrides: [{ provide: MAX_ORGANIZATIONS_PER_USER, useValue: 1 }],
    })
    close = test.close
    const { agent } = await signInAs(test.app, test.db, 'VIEWER')
    const create = () => agent.post('/api/organizations').send({ name: 'A' })
    expect((await create()).status).toBe(201)
    const refused = await create()
    expect(refused.status).toBe(409)
    expect(refused.body.message).toBe(
      'Cada pessoa pode criar até 1 organização',
    )
  })

  it('TROCA-06 quem não está em nenhuma organização cria a sua', async () => {
    const test = await setup()
    await test.db
      .delete(memberships)
      .where(eq(memberships.userId, test.user.id))
    const me = await test.agent.get('/api/auth/me')
    expect(me.status).toBe(200)
    expect(me.body.organizations).toEqual([])
    const created = await test.agent
      .post('/api/organizations')
      .send({ name: 'Minha' })
    expect((await test.listIn(created.body.id)).status).toBe(200)
  })
})

describe('organização do aplicativo MCP', () => {
  async function oauthSetup() {
    const ctx = await createOAuthApp({ defaultOrganization: false })
    close = ctx.close
    const { agent, user } = await signInAs(ctx.app, ctx.db, 'EDITOR')
    const clientId = await registerClient(ctx.app)
    return { ...ctx, agent, user, clientId }
  }

  it('TROCA-07 o aplicativo alcança só a organização escolhida', async () => {
    const ctx = await oauthSetup()
    await createConnection(ctx.db, ctx.app.get(CryptoService), {
      name: 'Da primeira',
    })
    const second = await ctx.agent
      .post('/api/organizations')
      .send({ name: 'Segunda' })
    const namesIn = async (organizationId: string) => {
      const { verifier, challenge } = pkce()
      const decision = await ctx.agent.post('/api/oauth/authorize').send({
        ...authorizeParams(ctx.clientId, challenge, { organizationId }),
        decision: 'allow',
      })
      expect(decision.status).toBe(200)
      const code = new URL(decision.body.redirectUrl).searchParams.get('code')
      const tokens = await exchangeCode(ctx.app, {
        code: code as string,
        clientId: ctx.clientId,
        verifier,
      })
      const client = await connectMcp(ctx.resource, tokens.body.access_token)
      try {
        const result = await client.callTool({
          name: 'list_connections',
          arguments: {},
        })
        return JSON.stringify(toolJson(result))
      } finally {
        await client.close()
      }
    }
    expect(await namesIn(TEST_ORGANIZATION_ID)).toContain('Da primeira')
    expect(await namesIn(second.body.id)).not.toContain('Da primeira')
  })

  it('TROCA-07 sem organização, ou com uma de que a pessoa não participa, não autoriza; recusar não pede', async () => {
    const ctx = await oauthSetup()
    const { organizationId: _, ...params } = authorizeParams(
      ctx.clientId,
      pkce().challenge,
    )
    for (const extra of [{}, { organizationId: randomUUID() }]) {
      const refused = await ctx.agent
        .post('/api/oauth/authorize')
        .send({ ...params, ...extra, decision: 'allow' })
      expect(refused.status).toBe(404)
      expect(refused.body).toEqual(NOT_FOUND)
    }
    const denied = await ctx.agent
      .post('/api/oauth/authorize')
      .send({ ...params, decision: 'deny' })
    expect(denied.status).toBe(200)
    expect(denied.body.redirectUrl).toContain('error=access_denied')
  })

  it('TROCA-07 quem foi desativado na organização não autoriza aplicativo nela', async () => {
    const ctx = await oauthSetup()
    await ctx.db
      .update(memberships)
      .set({ status: 'DISABLED' })
      .where(
        and(
          eq(memberships.userId, ctx.user.id),
          eq(memberships.organizationId, TEST_ORGANIZATION_ID),
        ),
      )
    const refused = await ctx.agent.post('/api/oauth/authorize').send({
      ...authorizeParams(ctx.clientId, pkce().challenge),
      decision: 'allow',
    })
    expect(refused.status).toBe(404)
  })
})

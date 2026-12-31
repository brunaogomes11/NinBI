import { randomUUID } from 'node:crypto'
import { Logger } from '@nestjs/common'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadOrganizationLimits } from '../../src/config/env'
import { CryptoService } from '../../src/crypto/crypto.service'
import { dashboardTabs, memberships, widgets } from '../../src/database/schema'
import { QuerySlots } from '../../src/limits/query-slots'
import { createAccountsApp, DAY, PASSWORD } from '../accounts/support'
import { TEST_ORGANIZATION_ID } from '../db'
import { createConnection, createDashboard, createUser } from '../factories'
import { deferred } from '../support/deferred'
import { seedOrganization } from '../support/organization-seed'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await close?.()
  close = undefined
})

type Limits = Partial<Record<'MEMBERS' | 'CONNECTIONS' | 'DASHBOARDS', number>>

async function setup(limits: Limits = {}, slots?: QuerySlots) {
  for (const [name, max] of Object.entries(limits)) {
    vi.stubEnv(`NINBI_ORG_MAX_${name}`, String(max))
  }
  const test = await createAccountsApp({
    overrides: slots ? [{ provide: QuerySlots, useValue: slots }] : [],
  })
  close = test.close
  const owner = await test.createAdmin()
  const admin = await test.signIn('admin@x.com')
  const crypto = test.app.get(CryptoService)
  // O que existe em outra organização não pode entrar na conta desta.
  await seedOrganization(test.db, crypto, 'org-b')
  test.sql.POSTGRES.whenVerify('ok')
  return {
    ...test,
    owner,
    admin,
    crypto,
    invite: (email: string) =>
      admin.post('/api/invitations').send({ email, role: 'VIEWER' }),
    connect: (name: string) =>
      admin.post('/api/connections').send({
        type: 'POSTGRES',
        name,
        host: 'pg.exemplo',
        port: 5432,
        database: 'vendas',
        ssl: true,
        username: 'leitor',
        password: 'x',
      }),
    connectMcp: (name: string) =>
      admin
        .post('/api/mcp/connections')
        .send({ name, endpoint: 'http://127.0.0.1:9/mcp' }),
    dashboard: (name: string) =>
      admin.post('/api/dashboards').send({ name, connectionId: null }),
    usage: async () => (await admin.get('/api/users/usage')).body,
  }
}

const memberLimit = (max: number) => ({
  code: 'MEMBER_LIMIT_REACHED',
  message: `A organização chegou ao limite de ${max} membros, contando os convites pendentes`,
})

describe('limites por organização', () => {
  it('SEG-04 os limites padrão são 25 membros, 10 conexões e 100 dashboards', () => {
    expect(loadOrganizationLimits({})).toMatchObject({
      members: 25,
      connections: 10,
      dashboards: 100,
    })
  })

  it('SEG-04 recusa o dashboard além do limite e o que existe continua aberto', async () => {
    const t = await setup({ DASHBOARDS: 1 })
    const { body } = await t.dashboard('Um').expect(201)
    const refused = await t.dashboard('Dois')
    expect(refused.status).toBe(409)
    expect(refused.body).toEqual({
      code: 'DASHBOARD_LIMIT_REACHED',
      message: 'A organização chegou ao limite de 1 dashboard',
    })
    await t.admin.get(`/api/dashboards/${body.id}`).expect(200)
    await t.admin.delete(`/api/dashboards/${body.id}`).expect(204)
    await t.dashboard('Dois').expect(201)
  })

  it('SEG-04 bancos e servidores MCP somam no limite de conexões', async () => {
    const t = await setup({ CONNECTIONS: 2 })
    await t.connect('Banco').expect(201)
    await t.connectMcp('MCP').expect(201)
    const verified = t.sql.POSTGRES.calls.length
    for (const refused of [await t.connect('Outro'), await t.connectMcp('O')]) {
      expect(refused.status).toBe(409)
      expect(refused.body).toEqual({
        code: 'CONNECTION_LIMIT_REACHED',
        message: 'A organização chegou ao limite de 2 conexões',
      })
    }
    // Recusa antes de testar o banco, que demora.
    const verifies = t.sql.POSTGRES.calls
      .slice(verified)
      .filter((call) => call.method === 'verify')
    expect(verifies).toHaveLength(0)
  })

  it('SEG-04 o convite pendente ocupa um lugar, e cancelar ou vencer o libera', async () => {
    const t = await setup({ MEMBERS: 2 })
    expect(await t.usage()).toEqual({ used: 1, max: 2 })
    const { body } = await t.invite('bia@x.com').expect(201)
    expect(await t.usage()).toEqual({ used: 2, max: 2 })
    const refused = await t.invite('davi@x.com')
    expect(refused.status).toBe(409)
    expect(refused.body).toEqual(memberLimit(2))
    // O convite que já ocupa lugar pode ser reenviado.
    await t.admin.post(`/api/invitations/${body.id}/resend`).expect(200)

    t.clock.advance(7 * DAY + 1)
    const admin = await t.signIn('admin@x.com')
    const invite = (email: string) =>
      admin.post('/api/invitations').send({ email, role: 'VIEWER' })
    const second = await invite('davi@x.com').expect(201)
    await admin.post(`/api/invitations/${body.id}/resend`).expect(409)
    await admin.delete(`/api/invitations/${second.body.id}`).expect(204)
    await admin.post(`/api/invitations/${body.id}/resend`).expect(200)
  })

  it('SEG-04 quem foi convidado usa o lugar guardado, mas não passa do limite', async () => {
    const t = await setup({ MEMBERS: 2 })
    await t.invite('bia@x.com').expect(201)
    const token = t.mailer.tokenFor('bia@x.com')
    const signup = () =>
      t.agent().post('/api/invitations/signup').send({
        token,
        name: 'Bia',
        password: PASSWORD,
        confirmPassword: PASSWORD,
      })
    // Outra pessoa entrou no lugar, por exemplo porque o limite diminuiu.
    const other = await createUser(t.db, { email: 'eva@x.com' })
    const refused = await signup()
    expect(refused.status).toBe(409)
    expect(refused.body).toEqual(memberLimit(2))
    // A recusa não gasta o convite.
    await t.admin.post(`/api/users/${other.id}/deactivate`).expect(200)
    await signup().expect(201)
    expect(await t.usage()).toEqual({ used: 2, max: 2 })
  })

  it('SEG-04 desativar libera o lugar e reativar precisa de um', async () => {
    const t = await setup({ MEMBERS: 2 })
    const eva = await createUser(t.db, { email: 'eva@x.com' })
    const path = `/api/users/${eva.id}`
    await t.admin.post(`${path}/reactivate`).expect(200) // já ativa: nada a contar
    await t.admin.post(`${path}/deactivate`).expect(200)
    const { body } = await t.invite('bia@x.com').expect(201)
    const refused = await t.admin.post(`${path}/reactivate`)
    expect(refused.body).toEqual(memberLimit(2))
    await t.admin.delete(`/api/invitations/${body.id}`).expect(204)
    await t.admin.post(`${path}/reactivate`).expect(200)
  })

  it('SEG-04 a contagem de membros é só do Admin', async () => {
    const t = await setup()
    await createUser(t.db, { email: 'eva@x.com', role: 'EDITOR' })
    const editor = await t.signIn('eva@x.com')
    await editor.get('/api/users/usage').expect(403)
    expect(await t.db.select().from(memberships)).not.toHaveLength(2)
  })

  it('SEG-03 sair da página devolve a vaga da consulta em andamento e da que espera', async () => {
    const slots = new QuerySlots(1, 5_000)
    const entered = vi.spyOn(slots, 'run')
    const t = await setup({}, slots)
    const connection = await createConnection(t.db, t.crypto, {
      type: 'POSTGRES',
    })
    const { id } = await createDashboard(t.db, {
      ownerId: t.owner.id,
      connectionId: connection.id,
    })
    const [tab] = await t.db
      .insert(dashboardTabs)
      .values({ id: randomUUID(), dashboardId: id, name: 'Aba', position: 0 })
      .returning()
    const widgetId = randomUUID()
    await t.db.insert(widgets).values({
      id: widgetId,
      dashboardId: id,
      tabId: tab?.id as string,
      title: 'Lento',
      cypher: "SELECT 'lenta' AS a",
      x: 0,
      y: 0,
      w: 6,
      h: 3,
    })
    const lines: string[] = []
    vi.spyOn(Logger.prototype, 'log').mockImplementation((line: unknown) => {
      lines.push(String(line))
    })
    t.sql.POSTGRES.whenRead('lenta', 'hang')
    t.sql.POSTGRES.whenRead('rapida', [{ a: 1 }])
    const path = `/api/dashboards/${id}`
    const slow = { cypher: "SELECT 'lenta' AS a" }
    const abandoned = [
      t.admin.post(`${path}/query`).send(slow),
      t.admin.post(`${path}/filter-options`).send(slow),
      t.admin.post(`${path}/widgets/${widgetId}/run`).send({}),
    ]
    for (const request of abandoned) request.end(() => {})
    await vi.waitFor(() => expect(entered).toHaveBeenCalledTimes(3))
    for (const request of abandoned) request.abort()
    await t.admin
      .post(`${path}/query`)
      .send({ cypher: "SELECT 'rapida' AS a" })
      .expect(200)
    // Só uma das três chegou ao banco; as que esperavam saíram da fila.
    expect(
      t.sql.POSTGRES.reads.filter((sql) => sql.includes('lenta')),
    ).toHaveLength(1)
    expect(
      lines.filter((line) => line.endsWith('result=canceled')),
    ).toHaveLength(3)
  })

  it('SEG-03 SEG-05 sem vaga, quem só vê lê o motivo e o log traz a organização', async () => {
    const slots = new QuerySlots(1, 20)
    const t = await setup({}, slots)
    const connection = await createConnection(t.db, t.crypto, {
      type: 'POSTGRES',
    })
    const { id } = await createDashboard(t.db, {
      ownerId: t.owner.id,
      connectionId: connection.id,
    })
    const lines: string[] = []
    vi.spyOn(Logger.prototype, 'log').mockImplementation((line: unknown) => {
      lines.push(String(line))
    })
    const occupied = deferred<void>()
    const running = slots.run(TEST_ORGANIZATION_ID, () => occupied.promise)
    const query = () =>
      t.admin
        .post(`/api/dashboards/${id}/query`)
        .send({ cypher: "SELECT 'segredo' AS a" })
    const refused = await query()
    expect(refused.status).toBe(429)
    expect(refused.body).toEqual({
      code: 'TOO_MANY_QUERIES',
      message: 'Muitas consultas ao mesmo tempo. Tente novamente.',
    })
    occupied.resolve()
    await running
    t.sql.POSTGRES.whenRead('segredo', [{ a: 'segredo' }])
    await query().expect(200)
    const logged = lines.filter((line) => line.startsWith('query '))
    expect(logged).toEqual([
      expect.stringMatching(
        new RegExp(`^query org=${TEST_ORGANIZATION_ID} .*result=busy$`),
      ),
      expect.stringMatching(
        new RegExp(`^query org=${TEST_ORGANIZATION_ID} .*result=ok$`),
      ),
    ])
    expect(lines.join()).not.toContain('segredo')
  })
})

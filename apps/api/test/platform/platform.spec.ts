import { randomUUID } from 'node:crypto'
import { ORGANIZATION_HEADER } from '@ninbi/contracts'
import { eq, inArray } from 'drizzle-orm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CryptoService } from '../../src/crypto/crypto.service'
import type { AppDatabase } from '../../src/database/database.module'
import {
  invitations,
  memberships,
  organizations,
  users,
} from '../../src/database/schema'
import { OrganizationLifecycleService } from '../../src/organizations/organization-lifecycle.service'
import { createAccountsApp, DAY, PASSWORD } from '../accounts/support'
import { createUser } from '../factories'
import { connectMcp, createOAuthApp, tokensFor } from '../oauth/oauth-support'
import { seedOrganization } from '../support/organization-seed'
import { signInAs } from '../support/sign-in'

const PATH = '/api/platform/organizations'
const OPERATOR = 'dono@x.com'
const TENANT = {
  name: 'Padaria do João',
  slug: 'padaria',
  adminEmail: 'joao@x.com',
}

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  vi.unstubAllEnvs()
  await close?.()
  close = undefined
})

/** O operador tem conta e não é membro de organização nenhuma. */
async function setup() {
  const test = await createAccountsApp({
    defaultOrganization: false,
    accounts: { signupEnabled: false, platformAdmins: [OPERATOR] },
  })
  close = test.close
  const operator = await createUser(test.db, {
    name: 'Dona',
    email: 'Dono@x.com',
  })
  await test.db.delete(memberships).where(eq(memberships.userId, operator.id))
  const agent = await test.signIn(OPERATOR)
  const list = async () => (await agent.get(PATH).expect(200)).body
  const lastToken = () =>
    /#([\w-]+)/.exec(test.mailer.sent.at(-1)?.text ?? '')?.[1] as string
  /** Cria a organização, e o primeiro Admin aceita o convite. */
  const tenantWithAdmin = async () => {
    await agent.post(PATH).send(TENANT).expect(201)
    const admin = test.agent()
    await admin
      .post('/api/invitations/signup')
      .send({
        token: lastToken(),
        name: 'João',
        password: PASSWORD,
        confirmPassword: PASSWORD,
      })
      .expect(201)
    const { id } = (await list()).find(
      (item: { slug: string }) => item.slug === TENANT.slug,
    )
    return {
      id: id as string,
      admin,
      connections: () =>
        admin.get('/api/connections').set(ORGANIZATION_HEADER, id),
    }
  }
  return {
    ...test,
    newAgent: test.agent,
    operator,
    agent,
    list,
    lastToken,
    tenantWithAdmin,
  }
}

describe('painel do operador', () => {
  it('PLAT-01 só o operador vê; para os demais a rota não existe', async () => {
    const test = await setup()
    const { agent: admin } = await signInAs(test.app, test.db, 'ADMIN')
    for (const [method, path] of [
      ['get', PATH],
      ['post', PATH],
      ['post', `${PATH}/${randomUUID()}/suspension`],
      ['delete', `${PATH}/${randomUUID()}/suspension`],
      ['post', `${PATH}/${randomUUID()}/first-admin`],
    ] as const) {
      const call = admin[method].bind(admin) as typeof admin.post
      const response = await call(path).send(TENANT)
      expect(response.status, `${method} ${path}`).toBe(404)
    }
    await test.newAgent().get(PATH).expect(401)
    const session = (agent: typeof admin) => agent.get('/api/auth/me')
    expect((await session(admin)).body).not.toHaveProperty('platformAdmin')
    expect((await session(test.agent)).body).toMatchObject({
      platformAdmin: true,
      organizations: [],
    })
  })

  it('PLAT-01 PLAT-03 lista só nome, endereço, situação e contagens', async () => {
    const test = await setup()
    const seeded = await seedOrganization(
      test.db,
      test.app.get(CryptoService),
      'org-b',
    )
    const rows = await test.list()
    expect(
      rows.find((row: { id: string }) => row.id === seeded.organizationId),
    ).toEqual({
      id: seeded.organizationId,
      name: 'org-b',
      slug: 'org-b',
      createdAt: expect.any(String),
      members: 2,
      connections: 2,
      dashboards: 1,
    })
    // Ser operador não abre a organização.
    await test.agent
      .get('/api/dashboards')
      .set(ORGANIZATION_HEADER, seeded.organizationId)
      .expect(404)
  })

  it('PLAT-01 com subdomínios, o painel só responde em admin.', async () => {
    const test = await setup()
    vi.stubEnv('NINBI_TENANT_SUBDOMAINS', 'true')
    vi.stubEnv('NINBI_PUBLIC_URL', 'http://bi.teste')
    const login = await test.agent
      .post('/api/auth/login')
      .set('Host', 'bi.teste')
      .send({ email: OPERATOR, password: PASSWORD })
      .expect(200)
    const cookie = (login.get('Set-Cookie') ?? []).find((item) =>
      item.startsWith('ninbi_shared_session='),
    ) as string
    const at = (host: string) =>
      test
        .newAgent()
        .get(PATH)
        .set('Host', host)
        .set('Cookie', cookie.split(';')[0] as string)
    await at('admin.bi.teste').expect(200)
    await at('bi.teste').expect(404)
    await at('padaria.bi.teste').expect(404)
  })
})

describe('organização criada pelo operador', () => {
  it('PLAT-04 cria com o endereço escolhido, convida o primeiro Admin, e o operador fica de fora', async () => {
    const test = await setup()
    const created = await test.agent.post(PATH).send(TENANT).expect(201)
    expect(created.body).toEqual({ emailSent: true })
    expect(test.mailer.sent.at(-1)?.to).toBe(TENANT.adminEmail)
    const [row] = await test.list()
    expect(row).toMatchObject({
      name: TENANT.name,
      slug: 'padaria',
      members: 0,
      firstAdmin: { email: TENANT.adminEmail },
    })
    const me = await test.agent.get('/api/auth/me')
    expect(me.body.organizations).toEqual([])
  })

  it('PLAT-04 o convidado entra como Admin pelo link', async () => {
    const test = await setup()
    const tenant = await test.tenantWithAdmin()
    await tenant.connections().expect(200)
    const me = await tenant.admin.get('/api/auth/me')
    expect(me.body.organizations).toEqual([
      { id: tenant.id, name: TENANT.name, slug: 'padaria', role: 'ADMIN' },
    ])
    expect((await test.list())[0]).not.toHaveProperty('firstAdmin')
  })

  it('PLAT-04 endereço repetido, reservado ou inválido é recusado no campo', async () => {
    const test = await setup()
    await test.agent.post(PATH).send(TENANT).expect(201)
    const taken = await test.agent.post(PATH).send(TENANT).expect(409)
    expect(taken.body).toMatchObject({
      code: 'SLUG_TAKEN',
      fieldErrors: { slug: 'Este endereço já está em uso' },
    })
    for (const slug of ['admin', 'www', '-a', 'a-', 'a.b', 'a b', 'ç', '']) {
      const refused = await test.agent.post(PATH).send({ ...TENANT, slug })
      expect(refused.status, slug).toBe(400)
      expect(refused.body.fieldErrors).toHaveProperty('slug')
    }
    expect(test.mailer.sent).toHaveLength(1)
  })

  it('PLAT-06 com o cadastro fechado, o cliente não cria organizações; o operador cria', async () => {
    const test = await setup()
    const tenant = await test.tenantWithAdmin()
    const create = (agent: typeof tenant.admin) =>
      agent.post('/api/organizations').send({ name: 'Minha' })
    const refused = await create(tenant.admin).expect(403)
    expect(refused.body.message).toBe(
      'Só quem administra o NinBI pode criar organizações',
    )
    const session = (agent: typeof tenant.admin) => agent.get('/api/auth/me')
    expect((await session(tenant.admin)).body).not.toHaveProperty(
      'canCreateOrganizations',
    )
    expect((await session(test.agent)).body.canCreateOrganizations).toBe(true)
    await create(test.agent).expect(201)
  })

  it('PLAT-05 reenviar troca o link e o e-mail; depois que alguém entra, não dá mais', async () => {
    const test = await setup()
    await test.agent.post(PATH).send(TENANT).expect(201)
    const oldToken = test.lastToken()
    const [{ id }] = await test.list()
    const resend = (email: string) =>
      test.agent.post(`${PATH}/${id}/first-admin`).send({ email })
    await resend('maria@x.com').expect(200)
    const rows = await test.db.select().from(invitations)
    expect(rows.map((row) => [row.email, row.role])).toEqual([
      ['maria@x.com', 'ADMIN'],
    ])
    const link = (token: string) =>
      test.agent.post('/api/invitations/link').send({ token })
    await link(oldToken).expect(410)
    await link(test.lastToken()).expect(200)

    await test.db.insert(memberships).values({
      organizationId: id,
      userId: (await createUser(test.db, { email: 'maria@x.com' })).id,
      role: 'ADMIN',
    })
    const refused = await resend(OPERATOR).expect(409)
    expect(refused.body.code).toBe('ORGANIZATION_HAS_MEMBERS')
  })
})

describe('suspensão', () => {
  it('PLAT-02 os membros param na próxima requisição, e reativar devolve tudo', async () => {
    const test = await setup()
    const tenant = await test.tenantWithAdmin()
    const suspension = `${PATH}/${tenant.id}/suspension`
    await test.agent.post(suspension).expect(204)
    const refused = await tenant.connections().expect(403)
    expect(refused.body).toEqual({
      code: 'ORGANIZATION_BLOCKED',
      message: 'Organização suspensa',
    })
    const me = await tenant.admin.get('/api/auth/me').expect(200)
    expect(me.body.organizations[0].blocked).toEqual({ reason: 'SUSPENDED' })
    expect((await test.list())[0].blocked).toEqual({ reason: 'SUSPENDED' })

    await test.agent.delete(suspension).expect(204)
    await tenant.connections().expect(200)
    await test.agent.post(`${PATH}/x/suspension`).expect(404)
    await test.agent.post(`${PATH}/${randomUUID()}/suspension`).expect(404)
  })

  it('PLAT-02 MEMB-02 o convite de uma organização fechada espera, sem criar conta', async () => {
    const test = await setup()
    await test.agent.post(PATH).send(TENANT).expect(201)
    const [{ id }] = await test.list()
    const token = test.lastToken()
    const signup = () =>
      test.newAgent().post('/api/invitations/signup').send({
        token,
        name: 'João',
        password: PASSWORD,
        confirmPassword: PASSWORD,
      })
    await test.agent.post(`${PATH}/${id}/suspension`).expect(204)
    const link = await test.agent.post('/api/invitations/link').send({ token })
    expect(link.status).toBe(403)
    expect(link.body.message).toBe('Organização suspensa')
    await signup().expect(403)
    const accounts = await test.db
      .select()
      .from(users)
      .where(eq(users.email, TENANT.adminEmail))
    expect(accounts).toEqual([])
    await test.agent.delete(`${PATH}/${id}/suspension`).expect(204)
    await signup().expect(201)
  })

  it('PLAT-02 o aplicativo MCP para e volta com a mesma autorização', async () => {
    const ctx = await createOAuthApp({
      accounts: { platformAdmins: [OPERATOR] },
    })
    close = ctx.close
    const { accessToken, user } = await tokensFor(ctx, 'EDITOR')
    const { agent } = await signInAs(ctx.app, ctx.db, 'VIEWER', OPERATOR)
    const suspension = `${PATH}/${user.organizationId}/suspension`
    await agent.post(suspension).expect(204)
    await expect(connectMcp(ctx.resource, accessToken)).rejects.toThrow()
    await agent.delete(suspension).expect(204)
    const client = await connectMcp(ctx.resource, accessToken)
    await client.close()
  })
})

describe('nome e exclusão', () => {
  it('CONF-01 o Admin muda o nome, e o endereço fica', async () => {
    const test = await setup()
    const tenant = await test.tenantWithAdmin()
    const rename = (name: string) =>
      tenant.admin
        .patch('/api/organization')
        .set(ORGANIZATION_HEADER, tenant.id)
        .send({ name })
    await rename('  Padaria Nova ').expect(204)
    expect((await test.list())[0]).toMatchObject({
      name: 'Padaria Nova',
      slug: 'padaria',
    })
    await rename('').expect(400)
    await test.db
      .update(memberships)
      .set({ role: 'EDITOR' })
      .where(eq(memberships.organizationId, tenant.id))
    await rename('Outra').expect(403)
  })

  it('CONF-02 o nome certo fecha na hora, e só um Admin dela cancela', async () => {
    const test = await setup()
    const tenant = await test.tenantWithAdmin()
    const request = (name: string) =>
      tenant.admin
        .post('/api/organization/deletion')
        .set(ORGANIZATION_HEADER, tenant.id)
        .send({ name })
    const wrong = await request('Padaria').expect(400)
    expect(wrong.body.fieldErrors.name).toBe(
      'O nome digitado não é o da organização',
    )
    await tenant.connections().expect(200)
    await request(TENANT.name).expect(204)
    expect((await tenant.connections().expect(403)).body.message).toBe(
      'Organização em exclusão',
    )
    expect((await test.list())[0].blocked).toEqual({
      reason: 'DELETING',
      deletesAt: '2026-01-08T12:00:00.000Z',
    })
    const cancel = `/api/organizations/${tenant.id}/deletion`
    const { agent: stranger } = await signInAs(test.app, test.db, 'ADMIN')
    await stranger.delete(cancel).expect(404)
    await test.agent.delete(cancel).expect(404)
    await tenant.admin.delete('/api/organizations/x/deletion').expect(404)
    await tenant.admin.delete(cancel).expect(204)
    await tenant.connections().expect(200)
  })

  it('CONF-02 cancelar a exclusão não desfaz a suspensão', async () => {
    const test = await setup()
    const tenant = await test.tenantWithAdmin()
    await tenant.admin
      .post('/api/organization/deletion')
      .set(ORGANIZATION_HEADER, tenant.id)
      .send({ name: TENANT.name })
      .expect(204)
    await test.agent.post(`${PATH}/${tenant.id}/suspension`).expect(204)
    await tenant.admin
      .delete(`/api/organizations/${tenant.id}/deletion`)
      .expect(204)
    expect((await tenant.connections().expect(403)).body.message).toBe(
      'Organização suspensa',
    )
  })

  it('CONF-02 CONF-03 após 7 dias tudo sai do banco, menos as contas', async () => {
    const test = await setup()
    const seeded = await seedOrganization(
      test.db,
      test.app.get(CryptoService),
      'org-b',
    )
    const lifecycle = test.app.get(OrganizationLifecycleService)
    await lifecycle.requestDeletion(
      seeded.organizationId,
      seeded.admin.id,
      'org-b',
    )
    test.clock.advance(7 * DAY - 1)
    await lifecycle.purge()
    expect(await rowsOf(test.db, seeded.organizationId)).not.toEqual([])
    test.clock.advance(1)
    await lifecycle.purge()
    expect(await rowsOf(test.db, seeded.organizationId)).toEqual([])
    const people = await test.db
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, [seeded.admin.id, seeded.member.id]))
    expect(people).toHaveLength(2)
    // As outras organizações continuam.
    expect(await test.db.select().from(organizations)).toHaveLength(1)
  })
})

/** As tabelas que ainda têm linha da organização, achadas pelo próprio banco. */
async function rowsOf(db: AppDatabase, organizationId: string) {
  const { rows: tables } = await db.execute<{ name: string }>(
    "select table_name as name from information_schema.columns where column_name = 'organization_id' and table_schema = 'public'",
  )
  const left: string[] = []
  for (const { name } of tables) {
    const { rows } = await db.execute(
      `select 1 from ${name} where organization_id = '${organizationId}' limit 1`,
    )
    if (rows.length > 0) left.push(name)
  }
  return left
}

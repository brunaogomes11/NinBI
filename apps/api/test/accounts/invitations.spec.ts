import { eq } from 'drizzle-orm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { invitations, memberships, users } from '../../src/database/schema'
import { TEST_ORGANIZATION } from '../db'
import { createUser } from '../factories'
import { createAccountsApp, DAY, PASSWORD } from './support'

const EMAIL = 'bia@x.com'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  vi.unstubAllEnvs()
  await close?.()
  close = undefined
})

async function setup() {
  const test = await createAccountsApp()
  close = test.close
  await test.createAdmin()
  const admin = await test.signIn('admin@x.com')
  const invite = (email = EMAIL, role = 'EDITOR') =>
    admin.post('/api/invitations').send({ email, role })
  return {
    ...test,
    admin,
    invite,
    async inviteLink(email = EMAIL, role = 'EDITOR') {
      const { body } = await invite(email, role).expect(201)
      return { id: body.id as string, token: test.mailer.tokenFor(email) }
    },
    open: (token: string) =>
      test.agent().post('/api/invitations/link').send({ token }),
    signup: (token: string) =>
      test.agent().post('/api/invitations/signup').send({
        token,
        name: 'Bia',
        password: PASSWORD,
        confirmPassword: PASSWORD,
      }),
  }
}

describe('convites do Admin', () => {
  it('MEMB-01 envia o convite e o lista com papel e validade de 7 dias', async () => {
    const test = await setup()
    const sent = await test.invite()
    expect(sent.status).toBe(201)
    expect(sent.body).toEqual({
      id: expect.any(String),
      email: EMAIL,
      role: 'EDITOR',
      expiresAt: new Date(test.clock.now().getTime() + 7 * DAY).toISOString(),
      emailSent: true,
    })
    const { emailSent: _sent, ...listed } = sent.body
    expect((await test.admin.get('/api/invitations')).body).toEqual([listed])
    const [mail] = test.mailer.sent
    const token = test.mailer.tokenFor(EMAIL)
    expect(mail?.text).toContain('Ana Admin convidou você')
    expect(mail?.text).toContain(TEST_ORGANIZATION.name)
    expect(mail?.text).toContain(`https://bi.teste/convite#${token}`)
    const [row] = await test.db.select().from(invitations)
    expect(JSON.stringify(row)).not.toContain(token)
  })

  it('MEMB-01 reenviar troca o link e renova o prazo; cancelar o invalida', async () => {
    const test = await setup()
    const { id, token: first } = await test.inviteLink()
    test.clock.advance(8 * DAY)
    expect((await test.open(first)).status).toBe(410)
    await test.signIn('admin@x.com')
    const admin = await test.signIn('admin@x.com')
    await admin.post(`/api/invitations/${id}/resend`).expect(200)
    const second = test.mailer.tokenFor(EMAIL)
    expect(second).not.toBe(first)
    await test.open(second).expect(200)
    await test.open(first).expect(410)
    await admin.delete(`/api/invitations/${id}`).expect(204)
    await test.open(second).expect(410)
    await admin.delete(`/api/invitations/${id}`).expect(404)
    await admin.post('/api/invitations/abc/resend').expect(404)
  })

  it('MEMB-01 recusa quem já é membro, ativo ou não, e convite repetido', async () => {
    const test = await setup()
    await createUser(test.db, { email: 'eva@x.com', status: 'DISABLED' })
    const member = await test.invite('EVA@x.com')
    expect([member.status, member.body.code]).toEqual([409, 'ALREADY_MEMBER'])
    await test.invite().expect(201)
    const again = await test.invite('BIA@x.com')
    expect([again.status, again.body.code]).toEqual([409, 'INVITATION_EXISTS'])
  })

  it('MEMB-01 CONTA-08 o convite fica na lista e a resposta avisa quando o e-mail falha', async () => {
    const test = await setup()
    test.mailer.failing = true
    const sent = await test.invite()
    expect([sent.status, sent.body.emailSent]).toEqual([201, false])
    expect((await test.admin.get('/api/invitations')).body).toHaveLength(1)
  })

  it('MEMB-01 limita os envios por hora de cada organização', async () => {
    vi.stubEnv('NINBI_ORG_MAX_MEMBERS', '100')
    const test = await setup()
    for (let i = 0; i < 30; i++) await test.invite(`p${i}@x.com`).expect(201)
    expect((await test.invite()).status).toBe(429)
  })

  it('MEMB-01 Editor e Visualizador não veem nem enviam convites', async () => {
    const test = await setup()
    for (const role of ['EDITOR', 'VIEWER'] as const) {
      await createUser(test.db, { email: `${role}@x.com`, role })
      const agent = await test.signIn(`${role}@x.com`)
      await agent.get('/api/invitations').expect(403)
      await agent
        .post('/api/invitations')
        .send({ email: EMAIL, role: 'ADMIN' })
        .expect(403)
    }
  })
})

describe('aceitar o convite', () => {
  it('MEMB-02 quem não tem conta define nome e senha e entra com o papel do convite', async () => {
    const test = await setup()
    await test.http
      .post('/api/auth/signup')
      .send({ name: 'Bia', email: EMAIL, organizationName: 'Outra' })
      .expect(204)
    await test.settled()
    const signupToken = test.mailer.tokenFor(EMAIL)
    const { token } = await test.inviteLink()
    expect((await test.open(token)).body).toEqual({
      email: EMAIL,
      role: 'EDITOR',
      organizationName: TEST_ORGANIZATION.name,
      invitedBy: 'Ana Admin',
      hasAccount: false,
    })
    const done = await test.signup(token)
    expect(done.status).toBe(201)
    expect(done.headers['set-cookie']).toBeDefined()
    expect(done.body).toMatchObject({
      name: 'Bia',
      email: EMAIL,
      organizations: [{ id: TEST_ORGANIZATION.id, role: 'EDITOR' }],
    })
    // O convite serve uma vez, some da lista e descarta o cadastro que estava pendente.
    await test.signup(token).expect(410)
    expect((await test.admin.get('/api/invitations')).body).toEqual([])
    await test.http
      .post('/api/auth/signup/link')
      .send({ token: signupToken })
      .expect(410)
  })

  it('MEMB-03 quem já tem conta não a recria: entra e aceita, somando a organização', async () => {
    const test = await setup()
    const { token } = await test.inviteLink('Bia@x.com', 'VIEWER')
    const [created] = await test.db
      .insert(users)
      .values(await otherAccount(test))
      .returning()
    expect((await test.open(token)).body.hasAccount).toBe(true)
    const refused = await test.signup(token)
    expect([refused.status, refused.body.code]).toEqual([409, 'EMAIL_TAKEN'])

    const accept = (agent: ReturnType<typeof test.agent>) =>
      agent.post('/api/invitations/accept').send({ token })
    expect((await accept(test.agent())).status).toBe(401)
    const other = await accept(test.admin)
    expect([other.status, other.body.code]).toEqual([
      403,
      'INVITATION_OTHER_EMAIL',
    ])
    const bia = await test.signIn(EMAIL)
    const accepted = await accept(bia)
    expect(accepted.status).toBe(200)
    expect(accepted.body).toMatchObject({
      id: TEST_ORGANIZATION.id,
      role: 'VIEWER',
    })
    expect((await accept(bia)).status).toBe(410)
    const rows = await test.db
      .select()
      .from(memberships)
      .where(eq(memberships.userId, created?.id as string))
    expect(rows).toMatchObject([{ role: 'VIEWER', status: 'ACTIVE' }])
  })
})

/** Conta com a senha dos testes, sem organização. */
async function otherAccount(test: Awaited<ReturnType<typeof setup>>) {
  const [admin] = await test.db.select().from(users)
  return {
    name: 'Bia',
    email: EMAIL,
    passwordHash: admin?.passwordHash as string,
  }
}

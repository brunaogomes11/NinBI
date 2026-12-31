import { eq } from 'drizzle-orm'
import request, { type Response } from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthService } from '../../src/auth/auth.service'
import { PasswordHasher } from '../../src/auth/password-hasher'
import { SessionService } from '../../src/auth/session.service'
import { memberships, sessions, users } from '../../src/database/schema'
import { TEST_ORGANIZATION } from '../db'
import { createUser } from '../factories'
import { createTestApp } from '../harness'

const MINUTE = 60 * 1000
const PASSWORD = 'senha-correta-123'

let close: (() => Promise<void>) | undefined

afterEach(async () => {
  await close?.()
  close = undefined
})

async function setup() {
  const test = await createTestApp()
  close = test.close
  return test
}

function sessionCookie(response: Response): string {
  const header = response.headers['set-cookie'] as unknown as string[]
  const cookie = header.find((item) => item.startsWith('ninbi_session='))
  if (!cookie) throw new Error('sem cookie de sessão')
  return cookie
}

describe('cadastro público', () => {
  const account = {
    name: 'Bia',
    email: 'bia@x.com',
  }

  it('preserva o primeiro acesso da instalação', async () => {
    const test = await setup()
    const response = await test.http.post('/api/auth/register').send(account)
    expect(response.status).toBe(409)
    expect(await test.db.select().from(users)).toEqual([])
    expect((await test.http.get('/api/setup/status')).body).toEqual({
      needsSetup: true,
    })
  })

  it('cria um Visualizador pendente que só entra após a aprovação do Admin', async () => {
    const test = await setup()
    const admin = await createUser(test.db, { role: 'ADMIN' })
    const guest = request.agent(test.app.getHttpServer())
    const registered = await guest
      .post('/api/auth/register')
      .send({ ...account, role: 'ADMIN', status: 'ACTIVE', password: PASSWORD })
    expect(registered.status).toBe(204)
    expect(registered.headers['set-cookie']).toBeUndefined()

    const credentials = { email: account.email, password: PASSWORD }
    expect((await guest.post('/api/auth/login').send(credentials)).status).toBe(
      401,
    )
    await test.http
      .post('/api/auth/login')
      .send({ email: admin.email, password: PASSWORD })
      .expect(200)
    const list = await test.http.get('/api/users').expect(200)
    const pending = list.body.find(
      (user: { email: string }) => user.email === account.email,
    )
    expect(pending).toMatchObject({
      name: account.name,
      role: 'VIEWER',
      status: 'PENDING',
    })
    await test.http.post(`/api/users/${pending.id}/deactivate`).expect(409)
    await test.http.post(`/api/users/${pending.id}/reactivate`).expect(409)
    const approval = `/api/users/${pending.id}/approve-registration`
    const temporaryPassword = 'provisoria-123'
    await guest.post(approval).send({ temporaryPassword }).expect(401)
    await test.http.post(approval).send({ temporaryPassword }).expect(200)
    await test.http
      .post(approval)
      .send({ temporaryPassword: 'outra-senha-123' })
      .expect(409)
    await guest.post('/api/auth/login').send(credentials).expect(401)
    const login = await guest
      .post('/api/auth/login')
      .send({ email: account.email, password: temporaryPassword })
      .expect(200)
    expect(login.body).toMatchObject({
      id: pending.id,
      organizations: [{ ...TEST_ORGANIZATION, role: 'VIEWER' }],
      mustChangePassword: true,
    })
  })

  it('CONTA cadastro pendente não entra com senha nenhuma, nem a usada para igualar o tempo de resposta', async () => {
    const test = await setup()
    await createUser(test.db, { role: 'ADMIN' })
    await test.http.post('/api/auth/register').send(account).expect(204)
    for (const password of ['senha-ficticia-sem-usuario', PASSWORD]) {
      const login = await test.http
        .post('/api/auth/login')
        .send({ email: account.email, password })
      expect(login.status, password).toBe(401)
    }
  })

  it('CONTA aprovar encerra as sessões abertas antes da aprovação', async () => {
    const test = await setup()
    const admin = await createUser(test.db, { role: 'ADMIN' })
    await test.http.post('/api/auth/register').send(account).expect(204)
    const [pending] = await test.db
      .select()
      .from(users)
      .where(eq(users.email, account.email))
    const { token } = await test.app
      .get(SessionService)
      .create(pending?.id as string)
    await test.http
      .post('/api/auth/login')
      .send({ email: admin.email, password: PASSWORD })
      .expect(200)
    await test.http
      .post(`/api/users/${pending?.id}/approve-registration`)
      .send({ temporaryPassword: 'provisoria-123' })
      .expect(200)
    expect(await test.app.get(SessionService).resolve(token)).toBeNull()
  })

  it('ORG-02 cadastro novo cai na organização da instalação, mesmo que outra tenha um Admin mais antigo', async () => {
    const test = await setup()
    const first = await createUser(test.db, { role: 'ADMIN' })
    const carla = await createUser(test.db, { email: 'carla@x.com' })
    const agent = request.agent(test.app.getHttpServer())
    await agent
      .post('/api/auth/login')
      .send({ email: carla.email, password: PASSWORD })
      .expect(200)
    await agent
      .post('/api/organizations')
      .send({ name: 'Da Carla' })
      .expect(201)
    await createUser(test.db, { email: 'bob@x.com', role: 'ADMIN' })
    await test.db
      .update(memberships)
      .set({ status: 'DISABLED' })
      .where(eq(memberships.userId, first.id))

    await test.http.post('/api/auth/register').send(account).expect(204)
    const rows = await test.db
      .select({ organizationId: memberships.organizationId })
      .from(memberships)
      .where(eq(memberships.status, 'PENDING'))
    expect(rows).toEqual([{ organizationId: TEST_ORGANIZATION.id }])
  })

  it('mantém a conta existente quando o e-mail coincide sem distinção de maiúsculas', async () => {
    const test = await setup()
    const admin = await createUser(test.db, {
      email: account.email,
      role: 'ADMIN',
    })
    await test.http
      .post('/api/auth/register')
      .send({
        ...account,
        email: account.email.toUpperCase(),
      })
      .expect(204)
    const accounts = await test.db.select().from(users)
    expect(accounts).toHaveLength(1)
    expect(admin).toMatchObject(accounts[0] ?? {})
    const [member, ...others] = await test.db.select().from(memberships)
    expect(others).toEqual([])
    expect(member).toMatchObject({ role: 'ADMIN', status: 'ACTIVE' })
  })
})

describe('login, logout e sessão atual', () => {
  it('ORG-02 login em andamento não abre sessão quando a senha muda antes de ele terminar', async () => {
    const test = await setup()
    const user = await createUser(test.db, { mustChangePassword: true })
    const { token } = await test.app.get(SessionService).create(user.id)
    const hasher = test.app.get(PasswordHasher)
    const verify = hasher.verify.bind(hasher)
    vi.spyOn(hasher, 'verify').mockImplementationOnce(async (...args) => {
      const matches = await verify(...args)
      // A dona define a senha enquanto o login com a provisória ainda não gravou a sessão.
      await test.app.get(AuthService).setInitialPassword({
        userId: user.id,
        sessionToken: token,
        newPassword: 'senha-so-minha-456',
      })
      return matches
    })

    const login = await test.http
      .post('/api/auth/login')
      .send({ email: 'ana@x.com', password: PASSWORD })
    expect(login.status).toBe(401)
    expect(login.body.code).toBe('INVALID_CREDENTIALS')
    expect(await test.db.select().from(sessions)).toHaveLength(1)
  })

  it('troca de senha em andamento não desfaz outra que terminou antes', async () => {
    const test = await setup()
    const user = await createUser(test.db)
    const { token } = await test.app.get(SessionService).create(user.id)
    const auth = test.app.get(AuthService)
    const hasher = test.app.get(PasswordHasher)
    const change = (newPassword: string) =>
      auth.changePassword({
        userId: user.id,
        sessionToken: token,
        currentPassword: PASSWORD,
        newPassword,
      })
    const verify = hasher.verify.bind(hasher)
    vi.spyOn(hasher, 'verify').mockImplementationOnce(async (...args) => {
      const matches = await verify(...args)
      await change('senha-da-dona-456')
      return matches
    })

    await expect(change('senha-do-intruso-789')).rejects.toMatchObject({
      code: 'CURRENT_PASSWORD_INCORRECT',
    })
    await test.http
      .post('/api/auth/login')
      .send({ email: 'ana@x.com', password: 'senha-da-dona-456' })
      .expect(200)
  })

  it('ORG-02 definir a própria senha encerra a sessão de quem entrou com a provisória', async () => {
    const test = await setup()
    await createUser(test.db, { mustChangePassword: true })
    const credentials = { email: 'ana@x.com', password: PASSWORD }
    const intruder = request.agent(test.app.getHttpServer())
    await intruder.post('/api/auth/login').send(credentials).expect(200)
    await test.http.post('/api/auth/login').send(credentials).expect(200)

    const newPassword = 'senha-so-minha-456'
    await test.http
      .post('/api/auth/initial-password')
      .send({ newPassword, confirmPassword: newPassword })
      .expect(204)

    await test.http.get('/api/auth/me').expect(200)
    await intruder.get('/api/auth/me').expect(401)
  })

  it('AUTH-01 login correto cria a sessão', async () => {
    const test = await setup()
    const user = await createUser(test.db)
    const login = await test.http
      .post('/api/auth/login')
      .send({ email: 'ana@x.com', password: PASSWORD })
    expect(login.status).toBe(200)
    expect(login.body).toEqual({
      id: user.id,
      name: 'Ana',
      email: 'ana@x.com',
      mustChangePassword: false,
      organizations: [{ ...TEST_ORGANIZATION, role: 'EDITOR' }],
    })
    const me = await test.http.get('/api/auth/me')
    expect(me.status).toBe(200)
    expect(me.body).toEqual(login.body)
  })

  it('AUTH-02 e-mail inexistente e senha errada dão a mesma resposta', async () => {
    const test = await setup()
    await createUser(test.db)
    const unknown = await test.http
      .post('/api/auth/login')
      .send({ email: 'ninguem@x.com', password: PASSWORD })
    const wrong = await test.http
      .post('/api/auth/login')
      .send({ email: 'ana@x.com', password: 'senha-errada-123' })
    expect(unknown.status).toBe(401)
    expect(wrong.status).toBe(401)
    expect(unknown.body).toEqual({
      code: 'INVALID_CREDENTIALS',
      message: 'E-mail ou senha incorretos',
    })
    expect(wrong.body).toEqual(unknown.body)
  })

  it('AUTH-04 cinco erros em 15 minutos bloqueiam o e-mail por 15 minutos', async () => {
    const test = await setup()
    await createUser(test.db)
    for (let i = 0; i < 5; i++) {
      const failed = await test.http
        .post('/api/auth/login')
        .send({ email: 'ana@x.com', password: 'senha-errada-123' })
      expect(failed.status).toBe(401)
    }
    const locked = await test.http
      .post('/api/auth/login')
      .send({ email: 'ana@x.com', password: PASSWORD })
    expect(locked.status).toBe(429)
    expect(locked.body).toEqual({
      code: 'TOO_MANY_ATTEMPTS',
      message: 'Muitas tentativas. Tente novamente em 15 minutos.',
    })
    test.clock.advance(15 * MINUTE)
    const released = await test.http
      .post('/api/auth/login')
      .send({ email: 'ana@x.com', password: PASSWORD })
    expect(released.status).toBe(200)
  })

  it('AUTH-06 logout encerra a sessão', async () => {
    const test = await setup()
    await createUser(test.db)
    const login = await test.http
      .post('/api/auth/login')
      .send({ email: 'ana@x.com', password: PASSWORD })
    const cookie = sessionCookie(login)
    const logout = await request(test.app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', cookie)
    expect(logout.status).toBe(204)
    const me = await request(test.app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', cookie)
    expect(me.status).toBe(401)
    expect(me.body.code).toBe('UNAUTHENTICATED')
  })

  it('AUTH-10 guarda só o hash com sal da senha', async () => {
    const test = await setup()
    await createUser(test.db)
    await createUser(test.db, { name: 'Bruno', email: 'bruno@x.com' })
    const rows = await test.db.select().from(users)
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row.passwordHash).not.toContain(PASSWORD)
      expect(row.passwordHash).toMatch(/^scrypt\$\d+\$\d+\$\d+\$.+\$.+$/)
    }
    expect(rows[0]?.passwordHash).not.toBe(rows[1]?.passwordHash)
  })

  it('AUTH-11 cookie de sessão é httpOnly', async () => {
    const test = await setup()
    await createUser(test.db)
    const login = await test.http
      .post('/api/auth/login')
      .send({ email: 'ana@x.com', password: PASSWORD })
    const cookie = sessionCookie(login)
    expect(cookie).toContain('HttpOnly')
    expect(cookie).toContain('SameSite=Lax')
    expect(cookie).toContain('Path=/')
  })

  it('TROCA-06 quem foi desativado entra, mas sem organização nenhuma', async () => {
    const test = await setup()
    await createUser(test.db, { status: 'DISABLED' })
    const login = await test.http
      .post('/api/auth/login')
      .send({ email: 'ana@x.com', password: PASSWORD })
    expect(login.status).toBe(200)
    expect(login.body.organizations).toEqual([])
    const inside = await test.http.get('/api/dashboards')
    expect(inside.status).toBe(404)
    expect(inside.body.code).toBe('ORGANIZATION_NOT_FOUND')
  })

  it('AUTH-03 corpo inválido responde 400 com a mensagem no campo', async () => {
    const test = await setup()
    const response = await test.http
      .post('/api/auth/login')
      .send({ email: 'ana@', password: '' })
    expect(response.status).toBe(400)
    expect(response.body.code).toBe('VALIDATION_ERROR')
    expect(response.body.fieldErrors).toEqual({
      email: 'Informe um e-mail válido',
      password: 'Informe a senha',
    })
  })
})

import request, { type Response } from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthService } from '../../src/auth/auth.service'
import { PasswordHasher } from '../../src/auth/password-hasher'
import { SessionService } from '../../src/auth/session.service'
import { sessions, users } from '../../src/database/schema'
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
      canCreateOrganizations: true,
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

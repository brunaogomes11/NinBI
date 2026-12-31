import { afterEach, describe, expect, it } from 'vitest'
import { SignupService } from '../../src/accounts/signup.service'
import { passwordResets, sessions, users } from '../../src/database/schema'
import { createUser } from '../factories'
import { createAccountsApp, HOUR, NEW_PASSWORD, PASSWORD } from './support'

const EMAIL = 'eva@x.com'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
})

async function setup() {
  const test = await createAccountsApp()
  close = test.close
  const user = await createUser(test.db, {
    email: EMAIL,
    mustChangePassword: true,
  })
  const ask = (email = EMAIL) =>
    test.http.post('/api/auth/password-reset').send({ email })
  return {
    ...test,
    user,
    ask,
    async requestLink() {
      await ask().expect(204)
      await test.settled()
      return test.mailer.tokenFor(EMAIL)
    },
    complete: (token: string, password = NEW_PASSWORD) =>
      test.http
        .post('/api/auth/password-reset/complete')
        .send({ token, password, confirmPassword: password }),
  }
}

describe('esqueci minha senha', () => {
  it('CONTA-07 e-mail sem conta recebe a mesma resposta, e nada é enviado', async () => {
    const test = await setup()
    const unknown = await test.ask('ninguem@x.com')
    const known = await test.ask('EVA@x.com')
    await test.settled()
    expect([unknown.status, unknown.body]).toEqual([known.status, known.body])
    expect(test.mailer.sent.map((mail) => mail.to)).toEqual([EMAIL])
  })

  it('CONTA-07 o link troca a senha, encerra as sessões e serve uma vez só', async () => {
    const test = await setup()
    const open = await test.signIn(EMAIL)
    const older = await test.requestLink()
    const token = await test.requestLink()
    const [row] = await test.db.select().from(passwordResets)
    expect(row?.tokenHash).toMatch(/^[0-9a-f]{64}$/)
    const link = await test.http
      .post('/api/auth/password-reset/link')
      .send({ token })
    expect(link.body).toEqual({ email: EMAIL })

    const done = await test.complete(token)
    expect(done.status).toBe(204)
    expect(done.headers['set-cookie']).toBeUndefined()
    expect((await open.get('/api/auth/me')).status).toBe(401)
    expect(await test.db.select().from(sessions)).toEqual([])
    for (const spent of [token, older]) {
      expect((await test.complete(spent, 'terceira-789')).body.code).toBe(
        'LINK_INVALID',
      )
    }
    const login = (password: string) =>
      test.agent().post('/api/auth/login').send({ email: EMAIL, password })
    await login(PASSWORD).expect(401)
    // Escolheu a própria senha: a provisória deixa de ser pedida (MIG-04).
    expect((await login(NEW_PASSWORD).expect(200)).body).toMatchObject({
      mustChangePassword: false,
    })
  })

  it.each([
    {
      path: '/api/auth/password',
      temporary: false,
      body: {
        currentPassword: PASSWORD,
        newPassword: NEW_PASSWORD,
        confirmPassword: NEW_PASSWORD,
      },
    },
    {
      path: '/api/auth/initial-password',
      temporary: true,
      body: { newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD },
    },
  ])(
    'CONTA-07 trocar a senha por $path invalida o link já enviado',
    async ({ path, temporary, body }) => {
      const test = await setup()
      await test.db.update(users).set({ mustChangePassword: temporary })
      const agent = await test.signIn(EMAIL)
      const token = await test.requestLink()
      await agent.post(path).send(body).expect(204)
      await test.complete(token, 'terceira-789').expect(410)
      await test.signIn(EMAIL, NEW_PASSWORD)
    },
  )

  it('CONTA-07 pedidos de conta com o e-mail da pessoa não travam o link de senha dela', async () => {
    const test = await setup()
    for (let i = 0; i < 5; i++) {
      await test.app
        .get(SignupService)
        .request({ name: 'X', email: EMAIL, organizationName: 'X' })
    }
    await test.requestLink()
    await test.app.get(SignupService).request({
      name: 'X',
      email: EMAIL,
      organizationName: 'X',
    })
    // 5 avisos de conta existente e o link: o sexto pedido de conta não saiu.
    expect(test.mailer.sent).toHaveLength(6)
  })

  it('CONTA-07 o link vence em 1 hora', async () => {
    const test = await setup()
    const token = await test.requestLink()
    test.clock.advance(HOUR)
    expect((await test.complete(token)).status).toBe(410)
    await test.signIn(EMAIL)
  })

  it('CONTA-07 redefinir a senha libera o login bloqueado por tentativas', async () => {
    const test = await setup()
    const login = (password: string) =>
      test.agent().post('/api/auth/login').send({ email: EMAIL, password })
    for (let i = 0; i < 5; i++) await login('errada-123')
    await login(PASSWORD).expect(429)
    await test.complete(await test.requestLink()).expect(204)
    await login(NEW_PASSWORD).expect(200)
  })
})

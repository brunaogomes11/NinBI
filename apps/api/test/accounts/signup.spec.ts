import { afterEach, describe, expect, it } from 'vitest'
import { ExpiredDataCleaner } from '../../src/accounts/expired-data.cleaner'
import {
  memberships,
  organizations,
  passwordResets,
  sessions,
  signupRequests,
  users,
} from '../../src/database/schema'
import { createUser } from '../factories'
import type { TestAppOptions } from '../harness'
import { createAccountsApp, DAY, HOUR, PASSWORD } from './support'

const REQUEST = {
  name: 'Davi',
  email: 'davi@x.com',
  organizationName: 'Oficina do Davi',
}
const LINK_INVALID = { code: 'LINK_INVALID' }

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
})

async function setup(options?: TestAppOptions) {
  const test = await createAccountsApp(options)
  close = test.close
  const signup = (body: object = REQUEST) =>
    test.http.post('/api/auth/signup').send(body)
  return {
    ...test,
    signup,
    async requestLink(body = REQUEST) {
      await signup(body).expect(204)
      await test.settled()
      return test.mailer.tokenFor(body.email)
    },
    complete: (token: string, password = PASSWORD) =>
      test.http
        .post('/api/auth/signup/complete')
        .send({ token, password, confirmPassword: password }),
  }
}

describe('criar conta', () => {
  it('CONTA-01 CONTA-08 o pedido só envia o link: nada é criado, e o banco guarda só o hash', async () => {
    const test = await setup()
    const token = await test.requestLink()
    expect(await test.db.select().from(users)).toEqual([])
    const [row] = await test.db.select().from(signupRequests)
    expect(row?.tokenHash).toMatch(/^[0-9a-f]{64}$/)
    expect(JSON.stringify(row)).not.toContain(token)
    const [mail] = test.mailer.sent
    expect(mail?.text).toContain(`https://bi.teste/cadastro/senha#${token}`)
    // Qualquer um digita qualquer e-mail: o texto dele não vai na mensagem.
    expect(JSON.stringify(mail)).not.toMatch(/Oficina|Davi/)
  })

  it('CONTA-02 e-mail com conta recebe a mesma resposta e um aviso no lugar do link', async () => {
    const test = await setup()
    await createUser(test.db, { email: 'davi@x.com' })
    const existing = await test.signup({ ...REQUEST, email: 'DAVI@x.com' })
    const fresh = await test.signup({ ...REQUEST, email: 'nova@x.com' })
    await test.settled()
    expect([existing.status, existing.body]).toEqual([fresh.status, fresh.body])
    const mail = test.mailer.sent.find((item) => item.to === 'davi@x.com')
    expect(mail?.subject).toBe('Você já tem conta no NinBI')
    expect(mail?.text).toContain('https://bi.teste/entrar')
    expect(mail?.text).toContain('https://bi.teste/esqueci-senha')
    expect(await test.db.select().from(signupRequests)).toHaveLength(1)
  })

  it('CONTA-03 abrir o link não o gasta; definir a senha cria conta, organização e sessão', async () => {
    const test = await setup()
    const token = await test.requestLink()
    for (let i = 0; i < 2; i++) {
      const link = await test.http
        .post('/api/auth/signup/link')
        .send({ token })
        .expect(200)
      expect(link.body).toEqual({
        email: 'davi@x.com',
        organizationName: 'Oficina do Davi',
      })
    }
    expect(await test.db.select().from(users)).toEqual([])

    const done = await test.complete(token)
    expect(done.status).toBe(201)
    expect(done.body).toMatchObject({
      name: 'Davi',
      email: 'davi@x.com',
      mustChangePassword: false,
      organizations: [
        { name: 'Oficina do Davi', slug: 'oficina-do-davi', role: 'ADMIN' },
      ],
    })
    expect((await test.http.get('/api/auth/me')).body).toEqual(done.body)
    await test.signIn('davi@x.com')
  })

  it('CONTA-04 link usado, vencido ou inventado responde igual', async () => {
    const test = await setup()
    const used = await test.requestLink()
    await test.complete(used).expect(201)
    const expired = await test.requestLink({ ...REQUEST, email: 'b@x.com' })
    test.clock.advance(DAY)
    for (const token of [used, expired, 'inventado']) {
      const link = await test.http.post('/api/auth/signup/link').send({ token })
      expect([link.status, link.body]).toEqual([
        410,
        expect.objectContaining(LINK_INVALID),
      ])
      const done = await test.complete(token)
      expect([done.status, done.body.code]).toEqual([410, 'LINK_INVALID'])
    }
    expect(await test.db.select().from(users)).toHaveLength(1)
  })

  it('CONTA-04 dois envios do mesmo link criam uma conta só', async () => {
    const test = await setup()
    const token = await test.requestLink()
    const results = await Promise.all([
      test.complete(token),
      test.complete(token),
    ])
    expect(results.map((item) => item.status).sort()).toEqual([201, 410])
    expect(await test.db.select().from(organizations)).toHaveLength(2) // a dos testes e a nova
    expect(await test.db.select().from(memberships)).toHaveLength(1)
  })

  it('CONTA-04 confirmar um pedido descarta os outros do mesmo e-mail', async () => {
    const test = await setup()
    const first = await test.requestLink()
    const second = await test.requestLink({ ...REQUEST, email: 'Davi@x.com' })
    await test.complete(second).expect(201)
    await test.complete(first).expect(410)
  })

  it('CONTA-05 pedidos com mais de 7 dias e links de senha vencidos saem do banco', async () => {
    const test = await setup()
    await test.requestLink()
    await createUser(test.db, { email: 'eva@x.com' })
    await test.http
      .post('/api/auth/password-reset')
      .send({ email: 'eva@x.com' })
      .expect(204)
    await test.settled()
    test.clock.advance(6 * DAY)
    await test.requestLink({ ...REQUEST, email: 'recente@x.com' })
    test.clock.advance(DAY + 1)
    await test.app.get(ExpiredDataCleaner).cleanLinks()
    const left = await test.db.select().from(signupRequests)
    expect(left.map((row) => row.email)).toEqual(['recente@x.com'])
    expect(await test.db.select().from(passwordResets)).toEqual([])
  })

  it('CONTA-06 o sexto pedido do mesmo IP em uma hora é recusado, somando conta e senha', async () => {
    const test = await setup()
    for (let i = 0; i < 4; i++) {
      await test.signup({ ...REQUEST, email: `p${i}@x.com` }).expect(204)
    }
    const reset = () =>
      test.http.post('/api/auth/password-reset').send({ email: 'a@x.com' })
    await reset().expect(204)
    for (const refused of [await reset(), await test.signup()]) {
      expect(refused.status).toBe(429)
      expect(refused.body.message).toMatch(/Muitos pedidos/)
    }
    test.clock.advance(HOUR + 1)
    await test.signup().expect(204)
  })

  it('CONTA-08 falha no envio não muda a resposta', async () => {
    const test = await setup()
    test.mailer.failing = true
    await test.signup().expect(204)
    await test.settled()
    expect(test.mailer.sent).toEqual([])
  })

  it('CONTA-09 com o cadastro fechado, só o operador recebe o link, e a resposta é a mesma', async () => {
    const test = await setup({
      accounts: { signupEnabled: false, platformAdmins: ['dono@x.com'] },
    })
    const stranger = await test.signup()
    const owner = await test.signup({ ...REQUEST, email: 'Dono@x.com' })
    await test.settled()
    expect([stranger.status, stranger.body]).toEqual([owner.status, owner.body])
    expect(test.mailer.sent.map((mail) => mail.to)).toEqual(['Dono@x.com'])
  })

  it('CONTA-01 recusa dados inválidos e senhas diferentes, sem abrir sessão', async () => {
    const test = await setup()
    const blank = await test.signup({ name: '', email: 'x' })
    expect(blank.status).toBe(400)
    expect(Object.keys(blank.body.fieldErrors).sort()).toEqual([
      'email',
      'name',
      'organizationName',
    ])
    const token = await test.requestLink()
    const different = await test.http
      .post('/api/auth/signup/complete')
      .send({ token, password: PASSWORD, confirmPassword: 'outra-senha-1' })
    expect(different.status).toBe(400)
    expect(await test.db.select().from(sessions)).toEqual([])
  })
})

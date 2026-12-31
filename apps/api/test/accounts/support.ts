import request from 'supertest'
import { createUser } from '../factories'
import { createTestApp, type TestAppOptions } from '../harness'

export const PASSWORD = 'senha-correta-123'
export const NEW_PASSWORD = 'senha-nova-456'
export const HOUR = 60 * 60 * 1000
export const DAY = 24 * HOUR

export async function createAccountsApp(options: TestAppOptions = {}) {
  const test = await createTestApp(options)
  const agent = () => request.agent(test.app.getHttpServer())
  return {
    ...test,
    agent,
    /** Navegador de alguém com conta e sessão. */
    async signIn(email: string, password = PASSWORD) {
      const signed = agent()
      await signed.post('/api/auth/login').send({ email, password }).expect(200)
      return signed
    },
    async createAdmin(email = 'admin@x.com') {
      return createUser(test.db, { name: 'Ana Admin', email, role: 'ADMIN' })
    },
  }
}

export type AccountsApp = Awaited<ReturnType<typeof createAccountsApp>>

import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import { createUser } from '../factories'
import { createTestApp } from '../harness'

const PASSWORD = 'senha-correta-123'

let close: (() => Promise<void>) | undefined

afterEach(async () => {
  await close?.()
  close = undefined
})

async function setupAdmin() {
  const test = await createTestApp()
  close = test.close
  await createUser(test.db, {
    name: 'Admin',
    email: 'admin@x.com',
    role: 'ADMIN',
  })
  const login = await test.http
    .post('/api/auth/login')
    .send({ email: 'admin@x.com', password: PASSWORD })
  expect(login.status).toBe(200)
  return test
}

describe('listar membros', () => {
  it('USR-01 lista em ordem alfabética de nome com e-mail, papel e situação', async () => {
    const test = await setupAdmin()
    await createUser(test.db, { name: 'bruno', email: 'bruno@x.com' })
    await createUser(test.db, {
      name: 'Carla',
      email: 'carla@x.com',
      role: 'VIEWER',
      status: 'DISABLED',
    })
    await createUser(test.db, { name: 'Ana', email: 'ana@x.com' })

    const response = await test.http.get('/api/users')
    expect(response.status).toBe(200)
    const rows = response.body as Array<Record<string, unknown>>
    expect(rows.map((row) => row.name)).toEqual([
      'Admin',
      'Ana',
      'bruno',
      'Carla',
    ])
    expect(rows[1]).toMatchObject({
      name: 'Ana',
      email: 'ana@x.com',
      role: 'EDITOR',
      status: 'ACTIVE',
    })
    expect(rows[3]).toMatchObject({
      name: 'Carla',
      email: 'carla@x.com',
      role: 'VIEWER',
      status: 'DISABLED',
    })
    expect(rows[1]).not.toHaveProperty('passwordHash')
  })

  it('ROLE-02 Editor e Visualizador recebem 403 na API de usuários', async () => {
    const test = await createTestApp()
    close = test.close
    await createUser(test.db, { email: 'editor@x.com', role: 'EDITOR' })
    await createUser(test.db, { email: 'viewer@x.com', role: 'VIEWER' })
    for (const email of ['editor@x.com', 'viewer@x.com']) {
      const agent = request.agent(test.app.getHttpServer())
      const login = await agent
        .post('/api/auth/login')
        .send({ email, password: PASSWORD })
      expect(login.status).toBe(200)
      expect((await agent.get('/api/users')).status).toBe(403)
      const post = await agent
        .post('/api/invitations')
        .send({ email: 'bia@x.com', role: 'VIEWER' })
      expect(post.status).toBe(403)
      expect(post.body.code).toBe('FORBIDDEN')
    }
  })
})

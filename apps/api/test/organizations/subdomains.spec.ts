import { ORGANIZATION_HEADER } from '@ninbi/contracts'
import request from 'supertest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TEST_ORGANIZATION, TEST_ORGANIZATION_ID } from '../db'
import { createUser } from '../factories'
import { createTestApp } from '../harness'
import { TEST_PASSWORD } from '../support/sign-in'

const SITE = 'bi.teste'
const HOME = `${TEST_ORGANIZATION.slug}.${SITE}`

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  vi.unstubAllEnvs()
  await close?.()
  close = undefined
})

async function setup(subdomains = 'true') {
  vi.stubEnv('NINBI_TENANT_SUBDOMAINS', subdomains)
  vi.stubEnv('NINBI_PUBLIC_URL', `http://${SITE}`)
  const test = await createTestApp({ defaultOrganization: false })
  close = test.close
  await createUser(test.db, { email: 'ana@x.com', role: 'ADMIN' })
  const server = request(test.app.getHttpServer())
  const login = await server
    .post('/api/auth/login')
    .set('Host', HOME)
    .send({ email: 'ana@x.com', password: TEST_PASSWORD })
    .expect(200)
  const cookie = (login.get('Set-Cookie') ?? [])[0] as string
  const session = cookie.split(';')[0] as string
  return {
    ...test,
    login,
    cookie,
    as: (method: 'get' | 'post', path: string, host: string) =>
      server[method](path).set('Host', host).set('Cookie', session),
  }
}

describe('subdomínio de cada organização', () => {
  it('SUB-02 a sessão vale no endereço principal e em todos os subdomínios, e sair a encerra', async () => {
    const test = await setup()
    expect(test.cookie).toMatch(/^ninbi_shared_session=/)
    expect(test.cookie).toContain(`Domain=${SITE};`)
    expect(test.cookie).toContain('HttpOnly')
    expect(test.login.body.siteUrl).toBe(`http://${SITE}`)
    for (const host of [SITE, HOME, `outra.${SITE}`]) {
      await test.as('get', '/api/auth/me', host).expect(200)
    }
    const logout = await test.as('post', '/api/auth/logout', HOME).expect(204)
    expect(logout.get('Set-Cookie')?.join()).toMatch(
      /ninbi_shared_session=;.*Domain=bi\.teste;/,
    )
    await test.as('get', '/api/auth/me', SITE).expect(401)
  })

  it('SUB-04 a organização só responde no próprio subdomínio', async () => {
    const test = await setup()
    const list = (host: string) =>
      test
        .as('get', '/api/connections', host)
        .set(ORGANIZATION_HEADER, TEST_ORGANIZATION_ID)
    await list(HOME).expect(200)
    await list(HOME.toUpperCase()).expect(200)
    for (const host of [SITE, `outra.${SITE}`, 'mal.com', `${HOME}.mal.com`]) {
      const refused = await list(host)
      expect(refused.status, host).toBe(404)
      expect(refused.body.code).toBe('ORGANIZATION_NOT_FOUND')
    }
  })

  it('SUB-05 desligado, nada muda: cookie só do endereço e organização pelo cabeçalho', async () => {
    const test = await setup('false')
    expect(test.cookie).toMatch(/^ninbi_session=/)
    expect(test.cookie).not.toContain('Domain')
    expect(test.login.body).not.toHaveProperty('siteUrl')
    await test
      .as('get', '/api/connections', SITE)
      .set(ORGANIZATION_HEADER, TEST_ORGANIZATION_ID)
      .expect(200)
  })

  it('SUB-06 nome reservado não vira endereço', async () => {
    const test = await setup()
    for (const name of ['Admin', 'WWW', 'Api']) {
      const { body } = await test
        .as('post', '/api/organizations', SITE)
        .send({ name })
        .expect(201)
      expect(body.slug).toMatch(new RegExp(`^${name.toLowerCase()}-\\d{4,6}$`))
    }
  })

  it.each([
    ['ligar', 'false', 'true'],
    ['desligar', 'true', 'false'],
  ])(
    'SUB-05 %s encerra a sessão do modo anterior, que não volta depois',
    async (_name, before, after) => {
      const test = await setup(before)
      await test.as('get', '/api/auth/me', SITE).expect(200)
      vi.stubEnv('NINBI_TENANT_SUBDOMAINS', after)
      const refused = await test.as('get', '/api/auth/me', SITE).expect(401)
      const cleared = refused.get('Set-Cookie')?.join() ?? ''
      expect(cleared).toContain(`${test.cookie.split('=')[0]}=;`)
      expect(cleared.includes(`Domain=${SITE};`)).toBe(before === 'true')
      vi.stubEnv('NINBI_TENANT_SUBDOMAINS', before)
      await test.as('get', '/api/auth/me', SITE).expect(401)
    },
  )
})

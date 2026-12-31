import { eq, isNull } from 'drizzle-orm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PasswordResetService } from '../src/accounts/password-reset.service'
import { SignupService } from '../src/accounts/signup.service'
import { SessionService } from '../src/auth/session.service'
import {
  invitations,
  memberships,
  oauthClients,
  oauthGrants,
  organizations,
  users,
} from '../src/database/schema'
import { OAuthAuthorizeService } from '../src/oauth/oauth-authorize.service'
import { OAUTH_CONFIG } from '../src/oauth/oauth-config'
import { TEST_ORGANIZATION_ID } from '../test/db'
import { createUser } from '../test/factories'
import { signInAs } from '../test/support/sign-in'
import { createIntApp } from './harness'

const PASSWORD = 'senha-correta-123'
const both = { password: PASSWORD, confirmPassword: PASSWORD }

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  vi.unstubAllEnvs()
  await close?.()
  close = undefined
})

async function setup(options?: Parameters<typeof createIntApp>[0]) {
  const test = await createIntApp(options)
  close = test.close
  return test
}

const statuses = (results: { status: number }[]) =>
  results.map((item) => item.status).sort()

describe('contas e convites no PostgreSQL real', () => {
  it('CONTA-04 abrir o mesmo cadastro várias vezes ao mesmo tempo cria uma conta e uma organização', async () => {
    const test = await setup()
    const email = 'davi@x.com'
    await test.app
      .get(SignupService)
      .request({ name: 'Davi', email, organizationName: 'Oficina' })
    const token = test.mailer.tokenFor(email)
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        test
          .anonymous()
          .post('/api/auth/signup/complete')
          .send({ token, ...both }),
      ),
    )
    expect(statuses(results)).toEqual([201, 410, 410, 410, 410])
    expect(await test.db.select().from(users)).toHaveLength(1)
    expect(await test.db.select().from(organizations)).toHaveLength(2)
  })

  it('CONTA-04 CONTA-07 links diferentes da mesma pessoa, usados juntos, não travam um ao outro', async () => {
    const test = await setup()
    const signups = test.app.get(SignupService)
    const resets = test.app.get(PasswordResetService)
    const useAll = async (path: string, tokens: string[]) =>
      statuses(
        await Promise.all(
          tokens.map((token) =>
            test
              .anonymous()
              .post(path)
              .send({ token, ...both }),
          ),
        ),
      )
    for (let round = 0; round < 10; round++) {
      const email = `p${round}@x.com`
      const linksFrom = async (request: () => Promise<void>) => {
        const tokens: string[] = []
        for (let i = 0; i < 3; i++) {
          await request()
          tokens.push(test.mailer.tokenFor(email))
        }
        return tokens
      }
      const signupLinks = await linksFrom(() =>
        signups.request({ name: 'P', email, organizationName: `Org ${round}` }),
      )
      expect(await useAll('/api/auth/signup/complete', signupLinks)).toEqual([
        201, 410, 410,
      ])
      const resetLinks = await linksFrom(() => resets.request(email))
      expect(
        await useAll('/api/auth/password-reset/complete', resetLinks),
      ).toEqual([204, 410, 410])
    }
  })

  it('MEMB-01 MEMB-02 convites simultâneos ao mesmo e-mail viram um só, aceito uma vez', async () => {
    const test = await setup()
    await createUser(test.db, { email: 'admin@x.com', role: 'ADMIN' })
    await test.http
      .post('/api/auth/login')
      .send({ email: 'admin@x.com', password: PASSWORD })
      .expect(200)
    const body = { email: 'bia@x.com', role: 'EDITOR' }
    const sent = await Promise.all(
      [1, 2, 3].map(() => test.http.post('/api/invitations').send(body)),
    )
    expect(statuses(sent)).toEqual([201, 409, 409])
    const token = test.mailer.tokenFor(body.email)
    const joined = await Promise.all(
      [1, 2, 3].map(() =>
        test
          .anonymous()
          .post('/api/invitations/signup')
          .send({ token, name: 'Bia', ...both }),
      ),
    )
    expect(statuses(joined).filter((status) => status === 201)).toHaveLength(1)
    expect(statuses(joined).every((status) => status < 500)).toBe(true)
    expect(await test.db.select().from(memberships)).toHaveLength(2)
    expect(await test.db.select().from(invitations)).toEqual([])
  })

  it('CONTA-07 autorizar um aplicativo durante a troca da senha nunca deixa a autorização valendo', async () => {
    const resource = 'https://bi.teste/mcp'
    const test = await setup({
      overrides: [
        {
          provide: OAUTH_CONFIG,
          useValue: { publicUrl: 'https://bi.teste' },
        },
      ],
    })
    const user = await createUser(test.db, { email: 'eva@x.com' })
    const redirect = 'http://127.0.0.1:1234/callback'
    const [client] = await test.db
      .insert(oauthClients)
      .values({
        id: '00000000-0000-4000-8000-0000000000aa',
        kind: 'DYNAMIC',
        name: 'App',
        redirectUris: [redirect],
        createdAt: new Date(),
      })
      .returning()
    const authorize = test.app.get(OAuthAuthorizeService)
    const resets = test.app.get(PasswordResetService)
    let refused = 0
    const rounds = 5
    for (let round = 0; round < rounds; round++) {
      const { token } = await test.app.get(SessionService).create(user.id)
      await resets.request(user.email)
      const decide = (delayMs: number) =>
        new Promise((done) => setTimeout(done, delayMs)).then(() =>
          authorize.decide(user, token, {
            organizationId: TEST_ORGANIZATION_ID,
            decision: 'allow',
            response_type: 'code',
            client_id: client?.id as string,
            redirect_uri: redirect,
            code_challenge: 'a'.repeat(43),
            code_challenge_method: 'S256',
            resource,
          }),
        )
      // O scrypt leva dezenas de ms: as autorizações se espalham antes, durante e depois.
      const results = await Promise.allSettled([
        resets.complete({
          token: test.mailer.tokenFor(user.email),
          password: `senha-nova-${round}00`,
          confirmPassword: `senha-nova-${round}00`,
        }),
        ...Array.from({ length: 40 }, (_, index) => decide(index * 5)),
      ])
      expect(results[0]?.status).toBe('fulfilled')
      refused += results.filter((item) => item.status === 'rejected').length
      const live = await test.db
        .select()
        .from(oauthGrants)
        .where(isNull(oauthGrants.revokedAt))
      expect(live).toEqual([])
    }
    // Sem recusas e sem aceites, a corrida não teria acontecido.
    expect(refused).toBeGreaterThan(0)
    expect(refused).toBeLessThan(rounds * 40)
    const all = await test.db
      .select()
      .from(oauthGrants)
      .where(eq(oauthGrants.userId, user.id))
    expect(all.length).toBeGreaterThan(0)
  })

  it('SEG-04 pedidos simultâneos não passam juntos pelo limite', async () => {
    vi.stubEnv('NINBI_ORG_MAX_MEMBERS', '3')
    vi.stubEnv('NINBI_ORG_MAX_DASHBOARDS', '2')
    const test = await setup()
    const { agent } = await signInAs(test.app, test.db, 'ADMIN')
    const six = (send: (n: number) => PromiseLike<{ status: number }>) =>
      Promise.all(Array.from({ length: 6 }, (_, n) => send(n)))
    const invited = await six((n) =>
      agent
        .post('/api/invitations')
        .send({ email: `m${n}@x.com`, role: 'VIEWER' }),
    )
    expect(statuses(invited)).toEqual([201, 201, 409, 409, 409, 409])
    const created = await six((n) =>
      agent.post('/api/dashboards').send({ name: `D${n}`, connectionId: null }),
    )
    expect(statuses(created)).toEqual([201, 201, 409, 409, 409, 409])
  })

  it('SEG-04 reativar a mesma pessoa duas vezes ao mesmo tempo usa um lugar só', async () => {
    vi.stubEnv('NINBI_ORG_MAX_MEMBERS', '2')
    const test = await setup()
    const { agent } = await signInAs(test.app, test.db, 'ADMIN')
    const eva = await createUser(test.db, {
      email: 'eva@x.com',
      status: 'DISABLED',
    })
    const results = await Promise.all(
      Array.from({ length: 4 }, () =>
        agent.post(`/api/users/${eva.id}/reactivate`),
      ),
    )
    expect(statuses(results)).toEqual([200, 200, 200, 200])
  })
})

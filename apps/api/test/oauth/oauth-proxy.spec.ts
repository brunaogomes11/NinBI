import request from 'supertest'
import { afterEach, describe, expect, it } from 'vitest'
import { loadTrustProxy } from '../../src/config/env'
import { createOAuthApp, REDIRECT_URI } from './oauth-support'

type Ctx = Awaited<ReturnType<typeof createOAuthApp>>

const REGISTRATIONS_PER_HOUR = 20

async function register(ctx: Ctx, forwardedFor: string) {
  return request(ctx.app.getHttpServer())
    .post('/api/oauth/register')
    .set('X-Forwarded-For', forwardedFor)
    .send({ client_name: 'X', redirect_uris: [REDIRECT_URI] })
}

describe('limite de registro atrás de proxy', () => {
  let ctx: Ctx | undefined
  afterEach(async () => {
    delete process.env.NINBI_TRUST_PROXY
    await ctx?.close()
    ctx = undefined
  })

  it('com NINBI_TRUST_PROXY cada cliente tem o seu limite, pelo IP de X-Forwarded-For', async () => {
    process.env.NINBI_TRUST_PROXY = 'loopback'
    ctx = await createOAuthApp()
    for (let i = 0; i < REGISTRATIONS_PER_HOUR; i++) {
      expect((await register(ctx, '203.0.113.7')).status).toBe(201)
    }
    expect((await register(ctx, '203.0.113.7')).status).toBe(429)
    // Outro cliente atrás do mesmo proxy ainda registra.
    expect((await register(ctx, '198.51.100.9')).status).toBe(201)
  })

  it('sem NINBI_TRUST_PROXY o X-Forwarded-For forjado não escapa do limite', async () => {
    ctx = await createOAuthApp()
    for (let i = 0; i < REGISTRATIONS_PER_HOUR; i++) {
      expect((await register(ctx, `203.0.113.${i}`)).status).toBe(201)
    }
    expect((await register(ctx, '198.51.100.9')).status).toBe(429)
  })

  it('NINBI_TRUST_PROXY aceita número de proxies ou lista; recusa true e lixo', () => {
    expect(loadTrustProxy({})).toBe(false)
    expect(loadTrustProxy({ NINBI_TRUST_PROXY: '' })).toBe(false)
    expect(loadTrustProxy({ NINBI_TRUST_PROXY: '1' })).toBe(1)
    expect(
      loadTrustProxy({ NINBI_TRUST_PROXY: 'loopback, 10.0.0.0/8, ::1' }),
    ).toEqual(['loopback', '10.0.0.0/8', '::1'])
    for (const value of ['true', '10.0.0.0/33', 'proxy.local']) {
      expect(() => loadTrustProxy({ NINBI_TRUST_PROXY: value }), value).toThrow(
        'NINBI_TRUST_PROXY',
      )
    }
  })
})

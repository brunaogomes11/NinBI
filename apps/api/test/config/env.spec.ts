import { describe, expect, it } from 'vitest'
import {
  loadAccountConfig,
  loadEnv,
  loadMailConfig,
  loadTenantSite,
} from '../../src/config/env'

const ENV = {
  DATABASE_URL: 'postgres://x',
  NINBI_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  NINBI_PUBLIC_URL: 'https://bi.exemplo.com',
  NINBI_COOKIE_SECURE: 'true',
  NINBI_SMTP_URL: 'smtps://u:segredo@smtp.exemplo.com:465',
  NINBI_MAIL_FROM: 'NinBI <ninbi@exemplo.com>',
}

describe('configuração obrigatória da conta', () => {
  it.each(['NINBI_PUBLIC_URL', 'NINBI_SMTP_URL', 'NINBI_MAIL_FROM'])(
    'SEG-06 a API não sobe sem %s, ausente ou vazia, e diz qual falta',
    (name) => {
      for (const value of [undefined, '', '  ']) {
        expect(() => loadEnv({ ...ENV, [name]: value })).toThrow(
          `${name} não definida`,
        )
      }
    },
  )

  it('SEG-06 aponta tudo o que falta de uma vez', () => {
    const { NINBI_SMTP_URL: _smtp, NINBI_MAIL_FROM: _from, ...rest } = ENV
    expect(() => loadEnv(rest)).toThrow(/NINBI_SMTP_URL.*\nNINBI_MAIL_FROM/)
  })

  it('SEG-06 https exige cookie seguro; http local não', () => {
    expect(() => loadEnv({ ...ENV, NINBI_COOKIE_SECURE: 'false' })).toThrow(
      /NINBI_COOKIE_SECURE/,
    )
    expect(() =>
      loadEnv({
        ...ENV,
        NINBI_COOKIE_SECURE: undefined,
        NINBI_PUBLIC_URL: 'http://localhost:8080',
      }),
    ).not.toThrow()
  })

  it('SUB-05 subdomínios nascem desligados e pedem um domínio de verdade', () => {
    expect(loadTenantSite(ENV)).toBeNull()
    const on = { ...ENV, NINBI_TENANT_SUBDOMAINS: 'true' }
    expect(() => loadEnv(on)).not.toThrow()
    expect(loadTenantSite(on)).toEqual({
      url: 'https://bi.exemplo.com',
      hostname: 'bi.exemplo.com',
    })
    for (const url of [
      'https://10.0.0.1',
      'https://localhost',
      'https://[::1]',
    ]) {
      expect(() => loadEnv({ ...on, NINBI_PUBLIC_URL: url })).toThrow(
        /NINBI_TENANT_SUBDOMAINS/,
      )
    }
  })

  it('SEG-06 valor inválido é recusado sem mostrar a senha do SMTP', () => {
    let message = ''
    try {
      loadEnv({ ...ENV, NINBI_SMTP_URL: 'https://u:segredo@x' })
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toMatch(/smtp:\/\//)
    expect(message).not.toContain('segredo')
    expect(() => loadEnv({ ...ENV, NINBI_MAIL_FROM: 'NinBI' })).toThrow(
      /NINBI_MAIL_FROM/,
    )
  })

  it('CONTA-09 o cadastro nasce fechado; a lista de operadores aceita espaços e maiúsculas', () => {
    expect(loadAccountConfig(ENV)).toEqual({
      publicUrl: 'https://bi.exemplo.com',
      signupEnabled: false,
      platformAdmins: [],
    })
    expect(
      loadAccountConfig({
        ...ENV,
        NINBI_SIGNUP_ENABLED: 'true',
        NINBI_PLATFORM_ADMINS: 'A@x.com, b@x.com,',
      }),
    ).toMatchObject({
      signupEnabled: true,
      platformAdmins: ['a@x.com', 'b@x.com'],
    })
    expect(() => loadEnv({ ...ENV, NINBI_SIGNUP_ENABLED: 'sim' })).toThrow(
      /NINBI_SIGNUP_ENABLED/,
    )
    expect(() => loadEnv({ ...ENV, NINBI_PLATFORM_ADMINS: 'ana' })).toThrow(
      /NINBI_PLATFORM_ADMINS/,
    )
    expect(loadMailConfig(ENV).from).toBe(ENV.NINBI_MAIL_FROM)
  })
})

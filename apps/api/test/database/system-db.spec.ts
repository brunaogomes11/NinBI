import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'

const SRC = resolve(__dirname, '../../src')

/** Quem pode ler o banco sem filtro de organização, e por quê. */
const ALLOWED: Record<string, string> = {
  'accounts/invitation-links.service.ts':
    'quem abre o convite ainda não é da organização',
  'accounts/password-reset.service.ts': 'a senha é da pessoa',
  'accounts/signup.service.ts':
    'o cadastro acontece antes de haver organização',
  'auth/auth.service.ts': 'o login acontece antes de haver organização',
  'auth/login-throttle.service.ts': 'tentativas por e-mail',
  'auth/session.service.ts': 'a sessão é da pessoa, não da organização',
  'database/database.module.ts': 'define os dois acessos',
  'health/health.controller.ts': 'só testa a conexão',
  'oauth/oauth-authorize.service.ts':
    'grava o código, que não é da organização',
  'oauth/oauth-clients.service.ts': 'o registro do aplicativo não tem dono',
  'oauth/oauth-grants.service.ts':
    'trocar a senha revoga em todas as organizações',
  'oauth/oauth-tokens.service.ts': 'descobre a organização a partir do token',
  'organizations/organizations.service.ts':
    'lista e cria as organizações da pessoa e confere se ela é membro',
  'organizations/organization-lifecycle.service.ts':
    'muda e apaga a própria organização, que o papel restrito só lê',
  'platform/platform.service.ts':
    'o operador vê contagens de todas as organizações',
}

it('ORG-03 só a lista fechada usa o banco sem filtro de organização', () => {
  const users = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => /\bSYSTEM_DB\b/.test(withoutComments(file)))
  expect(users.sort()).toEqual(Object.keys(ALLOWED).sort())
})

it('ORG-03 ninguém abre outra conexão com o banco do NinBI', () => {
  const openers = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .filter((file) => /DATABASE_URL/.test(withoutComments(file)))
  expect(openers.sort()).toEqual([
    'config/env.ts',
    'database/app-role.ts',
    'database/database.module.ts',
    'database/migrate-cli.ts',
  ])
})

function withoutComments(file: string): string {
  return readFileSync(join(SRC, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
}

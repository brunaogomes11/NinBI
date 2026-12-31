import { describe, expect, it } from 'vitest'
import type { ZodType } from 'zod'
import {
  changePasswordSchema,
  changeRoleSchema,
  initialPasswordSchema,
  invitationSignupSchema,
  loginSchema,
  newInvitationSchema,
  signupSchema,
} from './schemas'

/** Mensagem do primeiro erro de cada campo, ou null quando o valor é válido. */
function errorsOf(
  schema: ZodType,
  value: unknown,
): Record<string, string> | null {
  const result = schema.safeParse(value)
  if (result.success) return null
  const byField: Record<string, string> = {}
  for (const issue of result.error.issues) {
    const field = issue.path.join('.')
    if (!(field in byField)) byField[field] = issue.message
  }
  return byField
}

const validSignup = {
  token: 'token',
  name: 'Ana',
  password: 'senha1234',
  confirmPassword: 'senha1234',
}

const SHORT = 'A senha precisa ter ao menos 8 caracteres'

describe('invitationSignupSchema', () => {
  it('MEMB-02 senha com menos de 8 caracteres', () => {
    expect(
      errorsOf(invitationSignupSchema, {
        ...validSignup,
        password: '1234567',
        confirmPassword: '1234567',
      }),
    ).toEqual({ password: SHORT })
  })

  it('MEMB-02 senha com exatamente 8 caracteres é aceita', () => {
    expect(
      errorsOf(invitationSignupSchema, {
        ...validSignup,
        password: '12345678',
        confirmPassword: '12345678',
      }),
    ).toBeNull()
  })

  it('MEMB-02 senhas diferentes', () => {
    expect(
      errorsOf(invitationSignupSchema, {
        ...validSignup,
        confirmPassword: 'outra1234',
      }),
    ).toEqual({ confirmPassword: 'As senhas não conferem' })
  })

  it('MEMB-02 dados válidos passam', () => {
    expect(errorsOf(invitationSignupSchema, validSignup)).toBeNull()
  })
})

describe('loginSchema', () => {
  it('AUTH-03 e-mail vazio ou inválido e senha vazia', () => {
    expect(errorsOf(loginSchema, { email: '', password: 'x' })).toEqual({
      email: 'Informe o e-mail',
    })
    expect(errorsOf(loginSchema, { email: 'ana@', password: 'x' })).toEqual({
      email: 'Informe um e-mail válido',
    })
    expect(errorsOf(loginSchema, { email: 'ana@x.com', password: '' })).toEqual(
      { password: 'Informe a senha' },
    )
  })

  it('AUTH-03 e-mail e senha válidos passam', () => {
    expect(
      errorsOf(loginSchema, { email: 'ana@x.com', password: 'x' }),
    ).toBeNull()
  })
})

describe('signupSchema', () => {
  const valid = {
    name: 'Bruno',
    email: 'bruno@x.com',
    organizationName: 'Oficina',
  }

  it('CONTA-01 nome com 121 caracteres é recusado no campo e 120 passa', () => {
    expect(errorsOf(signupSchema, { ...valid, name: 'a'.repeat(121) })).toEqual(
      { name: 'O nome pode ter no máximo 120 caracteres' },
    )
    expect(
      errorsOf(signupSchema, { ...valid, name: 'a'.repeat(120) }),
    ).toBeNull()
  })

  it('CONTA-01 e-mail com 121 caracteres é recusado no campo e 120 passa', () => {
    const email = (size: number) =>
      `${'a'.repeat(size - '@x.com'.length)}@x.com`
    expect(errorsOf(signupSchema, { ...valid, email: email(121) })).toEqual({
      email: 'O e-mail pode ter no máximo 120 caracteres',
    })
    expect(errorsOf(signupSchema, { ...valid, email: email(120) })).toBeNull()
  })

  it('CONTA-01 nome vazio e e-mail mal formado', () => {
    expect(errorsOf(signupSchema, { ...valid, name: '' })).toEqual({
      name: 'Informe o nome',
    })
    expect(errorsOf(signupSchema, { ...valid, email: 'bruno' })).toEqual({
      email: 'Informe um e-mail válido',
    })
  })
})

describe('newInvitationSchema', () => {
  it('MEMB-01 aceita os três papéis e recusa outro', () => {
    for (const role of ['ADMIN', 'EDITOR', 'VIEWER']) {
      expect(
        errorsOf(newInvitationSchema, { email: 'bia@x.com', role }),
      ).toBeNull()
    }
    expect(
      errorsOf(newInvitationSchema, { email: 'bia@x.com', role: 'ROOT' }),
    ).toEqual({ role: 'Escolha um papel' })
  })
})

describe('changePasswordSchema', () => {
  it('PWD-03 nova senha com menos de 8 caracteres', () => {
    expect(
      errorsOf(changePasswordSchema, {
        currentPassword: 'atual1234',
        newPassword: '1234567',
      }),
    ).toEqual({ newPassword: SHORT })
  })

  it('PWD-01 senha atual vazia é recusada e dados válidos passam', () => {
    expect(
      errorsOf(changePasswordSchema, {
        currentPassword: '',
        newPassword: 'nova12345',
      }),
    ).toEqual({ currentPassword: 'Informe a senha atual' })
    expect(
      errorsOf(changePasswordSchema, {
        currentPassword: 'atual1234',
        newPassword: 'nova12345',
      }),
    ).toBeNull()
  })
})

describe('initialPasswordSchema', () => {
  it('USR-06 confirmação diferente e senha curta na senha definitiva', () => {
    expect(
      errorsOf(initialPasswordSchema, {
        newPassword: 'nova12345',
        confirmPassword: 'outra1234',
      }),
    ).toEqual({ confirmPassword: 'As senhas não conferem' })
    expect(
      errorsOf(initialPasswordSchema, {
        newPassword: '1234567',
        confirmPassword: '1234567',
      }),
    ).toEqual({ newPassword: SHORT })
    expect(
      errorsOf(initialPasswordSchema, {
        newPassword: 'nova12345',
        confirmPassword: 'nova12345',
      }),
    ).toBeNull()
  })
})

describe('changeRoleSchema', () => {
  it('ROLE-05 papel inválido é recusado e papel válido passa', () => {
    expect(errorsOf(changeRoleSchema, { role: 'ROOT' })).toEqual({
      role: 'Escolha um papel',
    })
    expect(errorsOf(changeRoleSchema, { role: 'VIEWER' })).toBeNull()
  })
})

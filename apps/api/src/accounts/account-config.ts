import { loadAccountConfig } from '../config/env'

export const ACCOUNT_CONFIG = Symbol('ACCOUNT_CONFIG')

export interface AccountConfig {
  /** Origem usada nos links dos e-mails. */
  publicUrl: string
  signupEnabled: boolean
  /** E-mails dos operadores, em minúsculas: criam conta mesmo com o cadastro fechado (CONTA-09). */
  platformAdmins: string[]
}

/** O operador é reconhecido pelo e-mail da conta, que só existe depois de confirmado. */
export function isPlatformAdmin(
  { platformAdmins }: AccountConfig,
  { email }: { email: string },
): boolean {
  return platformAdmins.includes(email.toLowerCase())
}

/** Com o cadastro fechado, quem monta as organizações é o operador (PLAT-06). */
export function canCreateOrganizations(
  config: AccountConfig,
  account: { email: string },
): boolean {
  return config.signupEnabled || isPlatformAdmin(config, account)
}

export const accountConfigFromEnv = (): AccountConfig => loadAccountConfig()

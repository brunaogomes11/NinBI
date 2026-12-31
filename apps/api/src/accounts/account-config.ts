import { loadAccountConfig } from '../config/env'

export const ACCOUNT_CONFIG = Symbol('ACCOUNT_CONFIG')

export interface AccountConfig {
  /** Origem usada nos links dos e-mails. */
  publicUrl: string
  signupEnabled: boolean
  /** E-mails dos operadores, em minúsculas: criam conta mesmo com o cadastro fechado (CONTA-09). */
  platformAdmins: string[]
}

export const accountConfigFromEnv = (): AccountConfig => loadAccountConfig()

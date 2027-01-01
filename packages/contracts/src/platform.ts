import { z } from 'zod'
import { MESSAGES } from './messages'
import { email, organizationName } from './schemas'
import { SLUG_MAX } from './slug'
import { RESERVED_SLUGS } from './tenant-url'

/** Subdomínio do painel do operador. É reservado: nenhuma organização o usa. */
export const PLATFORM_SLUG = 'admin'

/** Por que os membros não entram: suspensa pelo operador ou com exclusão marcada por um Admin. */
export type OrganizationBlock =
  | { reason: 'SUSPENDED' }
  | { reason: 'DELETING'; deletesAt: string }

/** Uma organização vista pelo operador: só contagens, nada do que há dentro (PLAT-03). */
export interface PlatformOrganizationDto {
  id: string
  name: string
  slug: string
  createdAt: string
  members: number
  connections: number
  dashboards: number
  blocked?: OrganizationBlock
  /** O convite do primeiro Admin, enquanto ninguém entrou. */
  firstAdmin?: { email: string; expiresAt: string }
}

/** O que foi criado ou reenviado, e se o e-mail do convite saiu. */
export interface PlatformInvitationSentDto {
  emailSent: boolean
}

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, MESSAGES.slugInvalid)
  .max(SLUG_MAX, MESSAGES.slugInvalid)
  .refine((value) => !RESERVED_SLUGS.includes(value), MESSAGES.slugReserved)

export const newTenantSchema = z.object({
  name: organizationName,
  slug,
  adminEmail: email,
})

export const firstAdminSchema = z.object({ email })

export type NewTenantInput = z.infer<typeof newTenantSchema>
export type FirstAdminInput = z.infer<typeof firstAdminSchema>

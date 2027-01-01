import { z } from 'zod'
import { MESSAGES } from './messages'
import type { OrganizationBlock } from './platform'
import { ROLES, type Role } from './roles'

/** Uma organização de que a pessoa é membro ativo, com o papel dela ali. */
export interface OrganizationDto {
  id: string
  name: string
  /** Parte do endereço: `/o/<slug>` ou, com subdomínios, `<slug>.<endereço do NinBI>`. */
  slug: string
  role: Role
  /** Só quando ela está fechada para os membros. */
  blocked?: OrganizationBlock
}

export interface SessionUserDto {
  id: string
  name: string
  email: string
  mustChangePassword: boolean
  /** Da participação mais antiga para a mais nova. */
  organizations: OrganizationDto[]
  /** O endereço principal, só quando cada organização tem o próprio subdomínio. */
  siteUrl?: string
  /** Só para o operador, que vê o painel da plataforma. */
  platformAdmin?: true
  /** Com o cadastro fechado, só o operador cria organizações (PLAT-06). */
  canCreateOrganizations?: true
}

export interface UserDto {
  id: string
  name: string
  email: string
  role: Role
  status: 'ACTIVE' | 'DISABLED'
  mustChangePassword: boolean
}

/** Lugares ocupados do limite da organização, contando os convites válidos. */
export interface MemberUsageDto {
  used: number
  max: number
}

/** O que a página "Defina sua senha" mostra do cadastro. */
export interface SignupLinkDto {
  email: string
  organizationName: string
}

export interface PasswordResetLinkDto {
  email: string
}

export interface InvitationDto {
  id: string
  email: string
  role: Role
  /** ISO 8601; no passado, o convite venceu e só volta a valer com "Reenviar". */
  expiresAt: string
}

/** Resposta de convidar e reenviar: o convite vale mesmo se o e-mail não saiu. */
export interface SentInvitationDto extends InvitationDto {
  emailSent: boolean
}

/** O que a página do convite mostra a quem abriu o link. */
export interface InvitationLinkDto {
  email: string
  role: Role
  organizationName: string
  /** Nulo quando quem convidou não tem mais conta. */
  invitedBy: string | null
  /** Com conta, a pessoa entra para aceitar; sem conta, define nome e senha. */
  hasAccount: boolean
}

const MAX_TEXT = 120

export const ORGANIZATION_NAME_MAX = 80

const name = z
  .string()
  .trim()
  .min(1, MESSAGES.nameRequired)
  .max(MAX_TEXT, MESSAGES.nameTooLong)

export const email = z
  .string()
  .trim()
  .min(1, MESSAGES.emailRequired)
  .max(MAX_TEXT, MESSAGES.emailTooLong)
  .pipe(z.email(MESSAGES.emailInvalid))

const newPassword = z.string().min(8, MESSAGES.passwordTooShort)

const role = z.enum(ROLES, MESSAGES.roleInvalid)

export const loginSchema = z.object({
  email,
  password: z.string().min(1, MESSAGES.passwordRequired),
})

export const organizationName = z
  .string()
  .trim()
  .min(1, MESSAGES.organizationNameInvalid)
  .max(ORGANIZATION_NAME_MAX, MESSAGES.organizationNameInvalid)

/** Senha digitada duas vezes. */
const passwordTwice = { password: newPassword, confirmPassword: z.string() }

function samePassword<
  T extends z.ZodType<{ password: string; confirmPassword: string }>,
>(schema: T) {
  return schema.refine((value) => value.password === value.confirmPassword, {
    message: MESSAGES.passwordsMismatch,
    path: ['confirmPassword'],
  })
}

/** Token de um link enviado por e-mail. */
const linkToken = z.string().min(1).max(200)

export const linkSchema = z.object({ token: linkToken })

/** "Criar conta": a senha só é pedida depois do link (CONTA-01). */
export const signupSchema = z.object({ name, email, organizationName })

export const signupCompleteSchema = samePassword(
  z.object({ token: linkToken, ...passwordTwice }),
)

export const passwordResetRequestSchema = z.object({ email })

export const passwordResetCompleteSchema = samePassword(
  z.object({ token: linkToken, ...passwordTwice }),
)

export const newInvitationSchema = z.object({ email, role })

export const invitationSignupSchema = samePassword(
  z.object({ token: linkToken, name, ...passwordTwice }),
)

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, MESSAGES.currentPasswordRequired),
  newPassword,
})

export const initialPasswordSchema = z
  .object({
    newPassword,
    confirmPassword: z.string(),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: MESSAGES.passwordsMismatch,
    path: ['confirmPassword'],
  })

export const changeRoleSchema = z.object({ role })

export const newOrganizationSchema = z.object({ name: organizationName })

/** O nome novo, ou o digitado para confirmar a exclusão. */
export const organizationNameSchema = newOrganizationSchema

export type OrganizationNameInput = z.infer<typeof organizationNameSchema>
export type NewOrganizationInput = z.infer<typeof newOrganizationSchema>
export type LoginInput = z.infer<typeof loginSchema>
export type LinkInput = z.infer<typeof linkSchema>
export type SignupInput = z.infer<typeof signupSchema>
export type SignupCompleteInput = z.infer<typeof signupCompleteSchema>
export type PasswordResetRequestInput = z.infer<
  typeof passwordResetRequestSchema
>
export type PasswordResetCompleteInput = z.infer<
  typeof passwordResetCompleteSchema
>
export type NewInvitationInput = z.infer<typeof newInvitationSchema>
export type InvitationSignupInput = z.infer<typeof invitationSignupSchema>
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>
export type InitialPasswordInput = z.infer<typeof initialPasswordSchema>
export type ChangeRoleInput = z.infer<typeof changeRoleSchema>

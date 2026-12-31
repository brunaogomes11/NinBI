import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common'
import type { Permission } from '@ninbi/contracts'
import type { Request } from 'express'
import type { Account, SessionUser } from './session.service'

export const IS_PUBLIC_KEY = 'ninbi:isPublic'

/** Rota que dispensa sessão. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true)

export const ACCOUNT_ROUTE_KEY = 'ninbi:accountRoute'

/**
 * Rota da pessoa, e não de uma organização: dispensa o cabeçalho e não alcança dado de nenhuma.
 * Sem este decorator, a rota exige a organização.
 */
export const AccountRoute = () => SetMetadata(ACCOUNT_ROUTE_KEY, true)

export const REQUIRED_PERMISSION_KEY = 'ninbi:requiredPermission'
export type RequiredPermission = Permission

/** Rota que exige a permissão da matriz de papéis; o `PermissionGuard` responde 403. */
export const RequirePermission = (permission: Permission) =>
  SetMetadata(REQUIRED_PERMISSION_KEY, permission)

export type AuthenticatedRequest = Request & {
  /** `Account` até o `OrganizationGuard` acrescentar a organização e o papel. */
  user?: Account | SessionUser
}

/** Usuário da sessão; nas rotas com `@AccountRoute()`, só a `Account`. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): SessionUser =>
    context.switchToHttp().getRequest<AuthenticatedRequest>()
      .user as SessionUser,
)

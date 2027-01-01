import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common'
import { MESSAGES, PLATFORM_SLUG, slugOfHost } from '@ninbi/contracts'
import {
  ACCOUNT_CONFIG,
  type AccountConfig,
  isPlatformAdmin,
} from '../accounts/account-config'
import type { AuthenticatedRequest } from '../auth/decorators'
import { AppError } from '../common/app-error'
import { loadTenantSite } from '../config/env'

/** Só operadores. Para os demais a rota não existe: 404, e não 403 (PLAT-01). */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(@Inject(ACCOUNT_CONFIG) private readonly config: AccountConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    const site = loadTenantSite()
    // Com subdomínios, a página de um cliente não alcança o painel.
    const here =
      !site || slugOfHost(request.hostname, site.hostname) === PLATFORM_SLUG
    if (here && request.user && isPlatformAdmin(this.config, request.user)) {
      return true
    }
    throw new AppError(404, 'NOT_FOUND', MESSAGES.platformNotFound)
  }
}

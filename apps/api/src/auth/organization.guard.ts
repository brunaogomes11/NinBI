import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { ORGANIZATION_HEADER, slugOfHost } from '@ninbi/contracts'
import { loadTenantSite } from '../config/env'
import { enterOrganization } from '../database/tenant-context'
import { OrganizationsService } from '../organizations/organizations.service'
import {
  ACCOUNT_ROUTE_KEY,
  type AuthenticatedRequest,
  IS_PUBLIC_KEY,
} from './decorators'

/**
 * Roda entre o `SessionGuard` e o `PermissionGuard`: põe a requisição na organização do cabeçalho,
 * com o papel da pessoa nela. Nada fica na sessão, então duas abas não interferem (TROCA-03).
 */
@Injectable()
export class OrganizationGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(OrganizationsService)
    private readonly organizations: OrganizationsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()]
    for (const key of [IS_PUBLIC_KEY, ACCOUNT_ROUTE_KEY]) {
      if (this.reflector.getAllAndOverride<boolean>(key, targets)) return true
    }
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    if (!request.user) return false
    const site = loadTenantSite()
    const member = await this.organizations.memberIn(
      request.user,
      request.get(ORGANIZATION_HEADER),
      // Com subdomínios, a página de uma organização não alcança outra (SUB-04).
      site ? { slug: slugOfHost(request.hostname, site.hostname) } : undefined,
    )
    request.user = member
    enterOrganization(member.organizationId)
    return true
  }
}

import { Body, Controller, HttpCode, Inject, Patch, Post } from '@nestjs/common'
import {
  type OrganizationNameInput,
  organizationNameSchema,
} from '@ninbi/contracts'
import { CurrentUser, RequirePermission } from '../auth/decorators'
import type { SessionUser } from '../auth/session.service'
import { ZodValidationPipe } from '../common/zod.pipe'
import { OrganizationLifecycleService } from './organization-lifecycle.service'

/** A organização atual, para o Admin dela. */
@RequirePermission('organization.manage')
@Controller('organization')
export class OrganizationController {
  constructor(
    @Inject(OrganizationLifecycleService)
    private readonly lifecycle: OrganizationLifecycleService,
  ) {}

  @Patch()
  @HttpCode(204)
  rename(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(organizationNameSchema))
    body: OrganizationNameInput,
  ): Promise<void> {
    return this.lifecycle.rename(user.organizationId, body.name)
  }

  @Post('deletion')
  @HttpCode(204)
  requestDeletion(
    @CurrentUser() user: SessionUser,
    @Body(new ZodValidationPipe(organizationNameSchema))
    body: OrganizationNameInput,
  ): Promise<void> {
    return this.lifecycle.requestDeletion(
      user.organizationId,
      user.id,
      body.name,
    )
  }
}

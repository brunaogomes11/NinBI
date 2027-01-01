import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Inject,
  Param,
  Post,
} from '@nestjs/common'
import {
  type NewOrganizationInput,
  newOrganizationSchema,
  type OrganizationDto,
} from '@ninbi/contracts'
import { AccountRoute, CurrentUser } from '../auth/decorators'
import type { Account } from '../auth/session.service'
import { ZodValidationPipe } from '../common/zod.pipe'
import { OrganizationLifecycleService } from './organization-lifecycle.service'
import { OrganizationsService } from './organizations.service'

@AccountRoute()
@Controller('organizations')
export class OrganizationsController {
  constructor(
    @Inject(OrganizationsService)
    private readonly organizations: OrganizationsService,
    @Inject(OrganizationLifecycleService)
    private readonly lifecycle: OrganizationLifecycleService,
  ) {}

  @Post()
  @HttpCode(201)
  create(
    @CurrentUser() user: Account,
    @Body(new ZodValidationPipe(newOrganizationSchema))
    body: NewOrganizationInput,
  ): Promise<OrganizationDto> {
    return this.organizations.create(user.id, body.name)
  }

  /** Fora da organização: ela está fechada enquanto a exclusão não é cancelada (CONF-02). */
  @Delete(':id/deletion')
  @HttpCode(204)
  cancelDeletion(
    @CurrentUser() user: Account,
    @Param('id') id: string,
  ): Promise<void> {
    return this.lifecycle.cancelDeletion(id, user.id)
  }
}

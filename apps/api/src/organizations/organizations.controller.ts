import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common'
import {
  type NewOrganizationInput,
  newOrganizationSchema,
  type OrganizationDto,
} from '@ninbi/contracts'
import { AccountRoute, CurrentUser } from '../auth/decorators'
import type { Account } from '../auth/session.service'
import { ZodValidationPipe } from '../common/zod.pipe'
import { OrganizationsService } from './organizations.service'

@AccountRoute()
@Controller('organizations')
export class OrganizationsController {
  constructor(
    @Inject(OrganizationsService)
    private readonly organizations: OrganizationsService,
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
}

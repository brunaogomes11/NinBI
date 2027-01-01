import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common'
import {
  type FirstAdminInput,
  firstAdminSchema,
  type NewTenantInput,
  newTenantSchema,
  type PlatformInvitationSentDto,
  type PlatformOrganizationDto,
} from '@ninbi/contracts'
import { AccountRoute, CurrentUser } from '../auth/decorators'
import type { Account } from '../auth/session.service'
import { ZodValidationPipe } from '../common/zod.pipe'
import { PlatformService } from './platform.service'
import { PlatformAdminGuard } from './platform-admin.guard'

/** O painel do operador: monta, acompanha e suspende organizações, sem entrar nelas. */
@AccountRoute()
@UseGuards(PlatformAdminGuard)
@Controller('platform/organizations')
export class PlatformController {
  constructor(
    @Inject(PlatformService) private readonly platform: PlatformService,
  ) {}

  @Get()
  list(): Promise<PlatformOrganizationDto[]> {
    return this.platform.list()
  }

  @Post()
  @HttpCode(201)
  create(
    @CurrentUser() operator: Account,
    @Body(new ZodValidationPipe(newTenantSchema)) body: NewTenantInput,
  ): Promise<PlatformInvitationSentDto> {
    return this.platform.create(operator, body)
  }

  @Post(':id/first-admin')
  @HttpCode(200)
  inviteFirstAdmin(
    @CurrentUser() operator: Account,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(firstAdminSchema)) body: FirstAdminInput,
  ): Promise<PlatformInvitationSentDto> {
    return this.platform.inviteFirstAdmin(operator, id, body.email)
  }

  @Post(':id/suspension')
  @HttpCode(204)
  suspend(
    @CurrentUser() operator: Account,
    @Param('id') id: string,
  ): Promise<void> {
    return this.platform.suspend(operator, id)
  }

  @Delete(':id/suspension')
  @HttpCode(204)
  reactivate(
    @CurrentUser() operator: Account,
    @Param('id') id: string,
  ): Promise<void> {
    return this.platform.reactivate(operator, id)
  }
}

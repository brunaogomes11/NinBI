import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
} from '@nestjs/common'
import {
  type ChangeRoleInput,
  changeRoleSchema,
  type MemberUsageDto,
  type UserDto,
} from '@ninbi/contracts'
import { CurrentUser, RequirePermission } from '../auth/decorators'
import type { SessionUser } from '../auth/session.service'
import { ZodValidationPipe } from '../common/zod.pipe'
import { UsersService } from './users.service'

@RequirePermission('users.manage')
@Controller('users')
export class UsersController {
  constructor(@Inject(UsersService) private readonly users: UsersService) {}

  @Get()
  list(): Promise<UserDto[]> {
    return this.users.list()
  }

  /** Quantos lugares do limite estão ocupados (SEG-04). */
  @Get('usage')
  usage(@CurrentUser() admin: SessionUser): Promise<MemberUsageDto> {
    return this.users.usage(admin.organizationId)
  }

  @Patch(':id/role')
  changeRole(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(changeRoleSchema)) body: ChangeRoleInput,
  ): Promise<UserDto> {
    return this.users.changeRole(id, body.role)
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  deactivate(@Param('id') id: string): Promise<UserDto> {
    return this.users.deactivate(id)
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  reactivate(
    @CurrentUser() admin: SessionUser,
    @Param('id') id: string,
  ): Promise<UserDto> {
    return this.users.reactivate(admin.organizationId, id)
  }
}

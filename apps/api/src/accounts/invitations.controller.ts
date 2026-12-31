import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Res,
} from '@nestjs/common'
import {
  type InvitationDto,
  type InvitationLinkDto,
  type InvitationSignupInput,
  invitationSignupSchema,
  type LinkInput,
  linkSchema,
  type NewInvitationInput,
  newInvitationSchema,
  type OrganizationDto,
  type SentInvitationDto,
  type SessionUserDto,
} from '@ninbi/contracts'
import type { Response } from 'express'
import {
  AccountRoute,
  CurrentUser,
  Public,
  RequirePermission,
} from '../auth/decorators'
import type { Account, SessionUser } from '../auth/session.service'
import { setSessionCookie } from '../auth/session-cookie'
import { ZodValidationPipe } from '../common/zod.pipe'
import { InvitationLinksService } from './invitation-links.service'
import { InvitationsService } from './invitations.service'

@Controller('invitations')
export class InvitationsController {
  constructor(
    @Inject(InvitationsService)
    private readonly invitations: InvitationsService,
    @Inject(InvitationLinksService)
    private readonly links: InvitationLinksService,
  ) {}

  @RequirePermission('users.manage')
  @Get()
  list(): Promise<InvitationDto[]> {
    return this.invitations.list()
  }

  @RequirePermission('users.manage')
  @Post()
  @HttpCode(201)
  create(
    @CurrentUser() admin: SessionUser,
    @Body(new ZodValidationPipe(newInvitationSchema)) body: NewInvitationInput,
  ): Promise<SentInvitationDto> {
    return this.invitations.create(admin, body)
  }

  @RequirePermission('users.manage')
  @Post(':id/resend')
  @HttpCode(200)
  resend(
    @CurrentUser() admin: SessionUser,
    @Param('id') id: string,
  ): Promise<SentInvitationDto> {
    return this.invitations.resend(admin, id)
  }

  @RequirePermission('users.manage')
  @Delete(':id')
  @HttpCode(204)
  cancel(@Param('id') id: string): Promise<void> {
    return this.invitations.cancel(id)
  }

  @Public()
  @Post('link')
  @HttpCode(200)
  link(
    @Body(new ZodValidationPipe(linkSchema)) body: LinkInput,
  ): Promise<InvitationLinkDto> {
    return this.links.link(body.token)
  }

  @AccountRoute()
  @Post('accept')
  @HttpCode(200)
  accept(
    @CurrentUser() account: Account,
    @Body(new ZodValidationPipe(linkSchema)) body: LinkInput,
  ): Promise<OrganizationDto> {
    return this.links.accept(account, body.token)
  }

  @Public()
  @Post('signup')
  @HttpCode(201)
  async signup(
    @Body(new ZodValidationPipe(invitationSignupSchema))
    body: InvitationSignupInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUserDto> {
    const { user, token } = await this.links.signup(body)
    setSessionCookie(res, token)
    return user
  }
}

import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common'
import {
  type LinkInput,
  linkSchema,
  type PasswordResetCompleteInput,
  type PasswordResetLinkDto,
  type PasswordResetRequestInput,
  passwordResetCompleteSchema,
  passwordResetRequestSchema,
  type SessionUserDto,
  type SignupCompleteInput,
  type SignupInput,
  type SignupLinkDto,
  signupCompleteSchema,
  signupSchema,
} from '@ninbi/contracts'
import type { Request, Response } from 'express'
import { Public } from '../auth/decorators'
import { setSessionCookie } from '../auth/session-cookie'
import { ZodValidationPipe } from '../common/zod.pipe'
import { BackgroundTasks } from './background-tasks'
import { LinkLimits } from './link-limits'
import { PasswordResetService } from './password-reset.service'
import { SignupService } from './signup.service'

/** Criar conta e recuperar a senha. O token vem sempre no corpo: o caminho vai ao log. */
@Public()
@Controller('auth')
export class AccountsController {
  constructor(
    @Inject(SignupService) private readonly signups: SignupService,
    @Inject(PasswordResetService) private readonly resets: PasswordResetService,
    @Inject(LinkLimits) private readonly limits: LinkLimits,
    @Inject(BackgroundTasks) private readonly background: BackgroundTasks,
  ) {}

  @Post('signup')
  @HttpCode(204)
  signup(
    @Req() req: Request,
    @Body(new ZodValidationPipe(signupSchema)) body: SignupInput,
  ): void {
    this.limits.assertIp(req.ip)
    this.background.run('signup', () => this.signups.request(body))
  }

  @Post('signup/link')
  @HttpCode(200)
  signupLink(
    @Body(new ZodValidationPipe(linkSchema)) body: LinkInput,
  ): Promise<SignupLinkDto> {
    return this.signups.link(body.token)
  }

  @Post('signup/complete')
  @HttpCode(201)
  async completeSignup(
    @Body(new ZodValidationPipe(signupCompleteSchema))
    body: SignupCompleteInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUserDto> {
    const { user, token } = await this.signups.complete(body)
    setSessionCookie(res, token)
    return user
  }

  @Post('password-reset')
  @HttpCode(204)
  requestPasswordReset(
    @Req() req: Request,
    @Body(new ZodValidationPipe(passwordResetRequestSchema))
    body: PasswordResetRequestInput,
  ): void {
    this.limits.assertIp(req.ip)
    this.background.run('password reset', () => this.resets.request(body.email))
  }

  @Post('password-reset/link')
  @HttpCode(200)
  passwordResetLink(
    @Body(new ZodValidationPipe(linkSchema)) body: LinkInput,
  ): Promise<PasswordResetLinkDto> {
    return this.resets.link(body.token)
  }

  @Post('password-reset/complete')
  @HttpCode(204)
  completePasswordReset(
    @Body(new ZodValidationPipe(passwordResetCompleteSchema))
    body: PasswordResetCompleteInput,
  ): Promise<void> {
    return this.resets.complete(body)
  }
}

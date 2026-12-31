import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
} from '@nestjs/common'
import {
  type ChangePasswordInput,
  changePasswordSchema,
  type InitialPasswordInput,
  initialPasswordSchema,
  type LoginInput,
  loginSchema,
  type RegisterInput,
  registerSchema,
  type SessionUserDto,
} from '@ninbi/contracts'
import type { Request, Response } from 'express'
import { ZodValidationPipe } from '../common/zod.pipe'
import { OrganizationsService } from '../organizations/organizations.service'
import { AuthService } from './auth.service'
import { AccountRoute, CurrentUser, Public } from './decorators'
import { type Account, SessionService } from './session.service'
import {
  clearSessionCookie,
  readSessionToken,
  setSessionCookie,
} from './session-cookie'

@AccountRoute()
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(OrganizationsService)
    private readonly organizations: OrganizationsService,
  ) {}

  @Public()
  @Post('register')
  @HttpCode(204)
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
  ): Promise<void> {
    await this.auth.register(body)
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionUserDto> {
    const { user, token } = await this.auth.login(body.email, body.password)
    setSessionCookie(res, token)
    return user
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const token = readSessionToken(req)
    if (token) await this.sessions.revoke(token)
    clearSessionCookie(res)
  }

  @Post('password')
  @HttpCode(204)
  async changePassword(
    @Req() req: Request,
    @CurrentUser() user: Account,
    @Body(new ZodValidationPipe(changePasswordSchema))
    body: ChangePasswordInput,
  ): Promise<void> {
    await this.auth.changePassword({
      userId: user.id,
      // O SessionGuard já validou o cookie: a sessão existe.
      sessionToken: readSessionToken(req) ?? '',
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
    })
  }

  @Post('initial-password')
  @HttpCode(204)
  async initialPassword(
    @CurrentUser() user: Account,
    @Req() req: Request,
    @Body(new ZodValidationPipe(initialPasswordSchema))
    body: InitialPasswordInput,
  ): Promise<void> {
    await this.auth.setInitialPassword({
      userId: user.id,
      // O SessionGuard já validou o cookie: a sessão existe.
      sessionToken: readSessionToken(req) ?? '',
      newPassword: body.newPassword,
    })
  }

  @Get('me')
  me(@CurrentUser() user: Account): Promise<SessionUserDto> {
    return this.organizations.sessionOf(user)
  }
}

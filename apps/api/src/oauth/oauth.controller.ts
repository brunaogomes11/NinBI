import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common'
import {
  type AuthorizedAppDto,
  type McpInfoDto,
  MESSAGES,
  type OAuthAuthorizeDecision,
  type OAuthAuthorizeInfoDto,
  type OAuthAuthorizeParams,
  type OAuthAuthorizeResultDto,
  oauthAuthorizeDecisionSchema,
  oauthAuthorizeParamsSchema,
} from '@ninbi/contracts'
import type { Request, Response } from 'express'
import { AccountRoute, CurrentUser, Public } from '../auth/decorators'
import type { Account, SessionUser } from '../auth/session.service'
import { readSessionToken } from '../auth/session-cookie'
import { Clock } from '../common/clock'
import { RateLimiter } from '../common/rate-limiter'
import { ZodValidationPipe } from '../common/zod.pipe'
import { OAuthAuthorizeService } from './oauth-authorize.service'
import { OAuthClientsService } from './oauth-clients.service'
import { OAUTH_CONFIG, type OAuthConfig, oauthUrls } from './oauth-config'
import { OAuthEndpointError, sendOAuthError } from './oauth-error'
import { OAuthGrantsService } from './oauth-grants.service'
import { OAuthTokensService } from './oauth-tokens.service'

/** Registros por IP por hora; o IP vem de `trust proxy` (NINBI_TRUST_PROXY). */
const REGISTERS_PER_HOUR = 20

@Controller('oauth')
export class OAuthController {
  private readonly registerLimit = new RateLimiter(
    REGISTERS_PER_HOUR,
    60 * 60 * 1000,
  )

  constructor(
    @Inject(OAUTH_CONFIG) private readonly config: OAuthConfig,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(OAuthClientsService) private readonly clients: OAuthClientsService,
    @Inject(OAuthAuthorizeService)
    private readonly authorizer: OAuthAuthorizeService,
    @Inject(OAuthTokensService) private readonly tokens: OAuthTokensService,
    @Inject(OAuthGrantsService) private readonly grants: OAuthGrantsService,
  ) {}

  @Public()
  @Post('register')
  async register(
    @Req() req: Request,
    @Body() body: unknown,
    @Res() res: Response,
  ): Promise<void> {
    try {
      this.assertEnabledOAuth()
      if (!this.registerLimit.take(req.ip ?? '-', this.clock.now().getTime())) {
        throw new OAuthEndpointError(
          429,
          'slow_down',
          'Muitos registros; tente mais tarde',
        )
      }
      await this.tokens.purgeExpired(this.clock.now())
      res
        .status(201)
        .set('Cache-Control', 'no-store')
        .json(await this.clients.register(body))
    } catch (error) {
      sendOAuthError(res, error)
    }
  }

  @Public()
  @Post('token')
  async token(@Body() body: unknown, @Res() res: Response): Promise<void> {
    try {
      this.assertEnabledOAuth()
      const tokens = await this.tokens.token(body)
      res
        .status(200)
        .set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' })
        .json(tokens)
    } catch (error) {
      sendOAuthError(res, error)
    }
  }

  @Public()
  @Post('revoke')
  async revoke(@Body() body: unknown, @Res() res: Response): Promise<void> {
    try {
      this.assertEnabledOAuth()
      await this.tokens.revoke(body)
      res.status(200).set('Cache-Control', 'no-store').end()
    } catch (error) {
      sendOAuthError(res, error)
    }
  }

  @AccountRoute()
  @Get('authorize/info')
  info(
    @CurrentUser() user: Account,
    @Query(new ZodValidationPipe(oauthAuthorizeParamsSchema))
    query: OAuthAuthorizeParams,
  ): Promise<OAuthAuthorizeInfoDto> {
    return this.authorizer.info(user, query)
  }

  @AccountRoute()
  @Post('authorize')
  @HttpCode(200)
  decide(
    @Req() req: Request,
    @CurrentUser() user: Account,
    @Body(new ZodValidationPipe(oauthAuthorizeDecisionSchema))
    body: OAuthAuthorizeDecision,
  ): Promise<OAuthAuthorizeResultDto> {
    return this.authorizer.decide(user, readSessionToken(req) ?? '', body)
  }

  @Get('mcp-info')
  mcpInfo(): McpInfoDto {
    return this.config.publicUrl
      ? { enabled: true, url: oauthUrls(this.config.publicUrl).resource }
      : { enabled: false, url: null }
  }

  @Get('grants')
  listGrants(
    @CurrentUser() user: SessionUser,
    @Query('all') all?: string,
  ): Promise<AuthorizedAppDto[]> {
    return this.grants.list(user, all === '1' || all === 'true')
  }

  @Delete('grants/:id')
  @HttpCode(204)
  async revokeGrant(
    @CurrentUser() user: SessionUser,
    @Param('id') id: string,
  ): Promise<void> {
    await this.grants.revoke(user, id)
  }

  private assertEnabledOAuth(): void {
    if (!this.config.publicUrl) {
      throw new OAuthEndpointError(404, 'not_found', MESSAGES.mcpDisabled)
    }
  }
}

import {
  createMcpHandler,
  type McpHttpHandler,
  requireBearerAuth,
} from '@modelcontextprotocol/server'
import {
  All,
  Controller,
  Inject,
  type OnModuleDestroy,
  Req,
  Res,
} from '@nestjs/common'
import type {
  Request as ExpressRequest,
  Response as ExpressResponse,
} from 'express'
import { Public } from '../auth/decorators'
import { Clock } from '../common/clock'
import { RateLimiter } from '../common/rate-limiter'
import { enterOrganization } from '../database/tenant-context'
import {
  OAUTH_CONFIG,
  type OAuthConfig,
  oauthUrls,
} from '../oauth/oauth-config'
import {
  type McpAuthExtra,
  NinbiTokenVerifier,
} from '../oauth/oauth-token-verifier'
import { OrganizationsService } from '../organizations/organizations.service'
import { NinbiMcpServerFactory } from './ninbi-mcp-server'

export const MCP_CALLS_PER_MINUTE = 120

/** `/mcp`: Streamable HTTP sem estado, com Bearer OAuth do NinBI (AD-143, MCPS-01). */
@Public()
@Controller('mcp')
export class McpHttpController implements OnModuleDestroy {
  private readonly handler: McpHttpHandler
  private readonly limiter = new RateLimiter(MCP_CALLS_PER_MINUTE, 60_000)

  constructor(
    @Inject(OAUTH_CONFIG) private readonly config: OAuthConfig,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(NinbiTokenVerifier) private readonly verifier: NinbiTokenVerifier,
    @Inject(OrganizationsService)
    private readonly organizations: OrganizationsService,
    @Inject(NinbiMcpServerFactory) factory: NinbiMcpServerFactory,
  ) {
    this.handler = createMcpHandler(factory.factory, { legacy: 'stateless' })
  }

  async onModuleDestroy(): Promise<void> {
    await this.handler.close()
  }

  @All()
  async serve(
    @Req() req: ExpressRequest,
    @Res() res: ExpressResponse,
  ): Promise<void> {
    if (!this.config.publicUrl) {
      res.status(404).json({ error: 'not_found' })
      return
    }
    const urls = oauthUrls(this.config.publicUrl)
    // Proteção contra DNS rebinding: navegador só da própria origem do NinBI.
    const origin = req.headers.origin
    if (origin && origin !== new URL(urls.issuer).origin) {
      res.status(403).json({ error: 'forbidden_origin' })
      return
    }
    const request = toWebRequest(req, urls.resource)
    const gate = requireBearerAuth({
      verifier: this.verifier,
      expectedResource: new URL(urls.resource),
      resourceMetadataUrl: urls.protectedResourceMetadata,
    })
    const auth = await gate(request)
    if (auth instanceof Response) {
      await sendWebResponse(auth, res)
      return
    }
    const { grantId, user } = auth.extra as McpAuthExtra
    await this.organizations.assertOpen(user.organizationId)
    enterOrganization(user.organizationId)
    if (!this.limiter.take(grantId, this.clock.now().getTime())) {
      res
        .status(429)
        .set('Retry-After', '60')
        .json({ error: 'too_many_requests' })
      return
    }
    const response = await this.handler.fetch(request, {
      authInfo: auth,
      parsedBody: req.method === 'POST' ? req.body : undefined,
    })
    await sendWebResponse(response, res)
  }
}

function toWebRequest(req: ExpressRequest, url: string): Request {
  const headers = new Headers()
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined) continue
    if (Array.isArray(value))
      for (const item of value) headers.append(name, item)
    else headers.set(name, value)
  }
  return new Request(url, { method: req.method, headers })
}

async function sendWebResponse(
  response: Response,
  res: ExpressResponse,
): Promise<void> {
  res.status(response.status)
  response.headers.forEach((value, name) => {
    if (name.toLowerCase() !== 'content-length') res.setHeader(name, value)
  })
  if (!response.body) {
    res.end()
    return
  }
  const reader = response.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    res.write(value)
  }
  res.end()
}

import { type INestApplication, RequestMethod } from '@nestjs/common'
import type { NestExpressApplication } from '@nestjs/platform-express'
import cookieParser from 'cookie-parser'
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express'
import { AppErrorFilter } from './common/error.filter'
import { HttpLoggingMiddleware } from './common/http-logging.middleware'
import { loadTrustProxy } from './config/env'
import { openTenantScope } from './database/tenant-context'
import { oauthCors } from './oauth/oauth-cors'

/** Corpo de `/mcp` até 1 MB (AD-143); o resto da API segue o padrão do Express. */
export const MCP_BODY_LIMIT = '1mb'

const mcpJson = express.json({ limit: MCP_BODY_LIMIT })

/** Mesma regra de rota do Express (sem diferenciar maiúsculas, barra final opcional): `/mcp/` também é o MCP. */
function isMcpPath(path: string): boolean {
  return /^\/mcp\/?$/i.test(path)
}

/** Lê o JSON de `/mcp` antes do parser padrão e responde o erro em JSON-RPC, não 500. */
function mcpBody(req: Request, res: Response, next: NextFunction) {
  if (!isMcpPath(req.path)) return next()
  mcpJson(req, res, (error?: { type?: string }) => {
    if (!error) return next()
    const tooLarge = error.type === 'entity.too.large'
    res.status(tooLarge ? 413 : 400).json({
      jsonrpc: '2.0',
      id: null,
      error: tooLarge
        ? { code: -32600, message: 'Requisição acima de 1 MB' }
        : { code: -32700, message: 'JSON inválido' },
    })
  })
}

/**
 * Nenhuma página do NinBI abre dentro de iframe de outro site: protege o "Autorizar" da página
 * de consentimento OAuth contra clickjacking, além do cookie SameSite=Lax.
 */
function denyFraming(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'")
  res.setHeader('X-Frame-Options', 'DENY')
  next()
}

export function configureApp(
  app: INestApplication,
  trustProxy: number | string[] | false = loadTrustProxy(),
): INestApplication {
  // Sem isto, atrás de proxy todo cliente tem o IP do proxy e divide o mesmo limite.
  ;(app as NestExpressApplication).set('trust proxy', trustProxy)
  const httpLogging = new HttpLoggingMiddleware()
  // O MCP e os metadados OAuth ficam na raiz: `/mcp` e `/.well-known/...` (AD-141, AD-143).
  app.setGlobalPrefix('api', {
    exclude: [
      { path: 'mcp', method: RequestMethod.ALL },
      {
        path: '.well-known/oauth-protected-resource',
        method: RequestMethod.GET,
      },
      {
        path: '.well-known/oauth-protected-resource/mcp',
        method: RequestMethod.GET,
      },
      {
        path: '.well-known/oauth-authorization-server',
        method: RequestMethod.GET,
      },
    ],
  })
  app.use((req: Request, res: Response, next: NextFunction) =>
    httpLogging.use(req, res, next),
  )
  app.use(denyFraming)
  // Antes dos guards: é o `SessionGuard` quem define a organização do escopo.
  app.use((_req: Request, _res: Response, next: NextFunction) =>
    openTenantScope(next),
  )
  app.use(oauthCors)
  app.use(mcpBody)
  app.use(cookieParser())
  app.useGlobalFilters(new AppErrorFilter())
  return app
}

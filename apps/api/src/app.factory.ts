import { type INestApplication, RequestMethod } from '@nestjs/common'
import cookieParser from 'cookie-parser'
import type { NextFunction, Request, Response } from 'express'
import { AppErrorFilter } from './common/error.filter'
import { HttpLoggingMiddleware } from './common/http-logging.middleware'
import { oauthCors } from './oauth/oauth-cors'

export function configureApp(app: INestApplication): INestApplication {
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
  app.use(oauthCors)
  app.use(cookieParser())
  app.useGlobalFilters(new AppErrorFilter())
  return app
}

import type { NextFunction, Request, Response } from 'express'

/** Endpoints OAuth que clientes MCP de navegador chamam de outra origem; nenhum usa cookie. */
const CORS_PATHS = new Set([
  '/.well-known/oauth-protected-resource',
  '/.well-known/oauth-protected-resource/mcp',
  '/.well-known/oauth-authorization-server',
  '/api/oauth/register',
  '/api/oauth/token',
  '/api/oauth/revoke',
])

export function oauthCors(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!CORS_PATHS.has(req.path)) {
    next()
    return
  }
  res.set({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, MCP-Protocol-Version',
    'Access-Control-Max-Age': '86400',
  })
  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }
  next()
}

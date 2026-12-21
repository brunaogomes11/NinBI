import type { Response } from 'express'

/** Erro no formato OAuth (`{ error, error_description }`), para os endpoints que os clientes MCP chamam direto. */
export class OAuthEndpointError extends Error {
  constructor(
    readonly status: number,
    readonly error: string,
    readonly description: string,
  ) {
    super(description)
  }
}

export function sendOAuthError(res: Response, error: unknown): void {
  if (error instanceof OAuthEndpointError) {
    res
      .status(error.status)
      .set('Cache-Control', 'no-store')
      .json({ error: error.error, error_description: error.description })
    return
  }
  throw error
}

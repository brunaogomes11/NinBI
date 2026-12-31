import { createParamDecorator, type ExecutionContext } from '@nestjs/common'
import type { Response } from 'express'

/** Aborta quando a conexão fecha antes da resposta: a pessoa saiu da página ou trocou o filtro. */
export function signalOf(res: Response): AbortSignal {
  const abort = new AbortController()
  if (res.destroyed) abort.abort()
  res.on('close', () => {
    if (!res.writableEnded) abort.abort()
  })
  return abort.signal
}

/**
 * Toda rota que consulta uma fonte repassa este sinal: a consulta abandonada seguiria ocupando
 * uma vaga da organização (SEG-03).
 */
export const ClientSignal = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AbortSignal =>
    signalOf(context.switchToHttp().getResponse<Response>()),
)

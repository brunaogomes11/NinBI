import type { CallToolResult } from '@modelcontextprotocol/server'
import { Logger } from '@nestjs/common'
import { MESSAGES } from '@ninbi/contracts'
import { AppError } from '../common/app-error'
import { describeError } from '../common/describe-error'
import { organizationLogField } from '../database/tenant-context'
import { OperationError } from './dashboard-operations'

const logger = new Logger('Mcp')

export function toolOk(data: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(data) }],
    structuredContent: data,
  }
}

/** Erro de negócio como resultado `isError`, para a IA corrigir; nunca com argumentos (MCPS-16). */
export function toolError(error: unknown): CallToolResult {
  let body: Record<string, unknown>
  if (error instanceof OperationError) {
    body = {
      code: 'INVALID_OPERATION',
      message: error.message,
      operationIndex: error.index,
    }
  } else if (error instanceof AppError) {
    body = { code: error.code, message: error.message }
    if (error.fieldErrors) body.fieldErrors = error.fieldErrors
  } else {
    logger.error(`mcp tool unexpected error=${describeError(error)}`)
    body = { code: 'INTERNAL_ERROR', message: MESSAGES.internalError }
  }
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify(body) }],
  }
}

export interface ToolLogContext {
  userId: string
  clientId: string
}

/** Executa a ferramenta com o log de AD-143: nome, usuário, cliente, resultado e duração. */
export async function runTool(
  name: string,
  log: ToolLogContext,
  handler: () => Promise<Record<string, unknown>>,
): Promise<CallToolResult> {
  const started = Date.now()
  let result = 'ok'
  try {
    return toolOk(await handler())
  } catch (error) {
    result =
      error instanceof AppError &&
      (error.status === 403 || error.code === 'FORBIDDEN')
        ? 'denied'
        : 'error'
    return toolError(error)
  } finally {
    logger.log(
      `mcp ${organizationLogField()} tool=${name} user=${log.userId} client=${log.clientId} result=${result} durationMs=${Date.now() - started}`,
    )
  }
}

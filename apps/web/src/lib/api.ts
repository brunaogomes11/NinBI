import {
  type ApiErrorBody,
  type ErrorCode,
  MESSAGES,
  ORGANIZATION_HEADER,
} from '@ninbi/contracts'

export class ApiError extends Error {
  readonly status: number
  readonly code: ErrorCode
  readonly fieldErrors?: Record<string, string>

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    fieldErrors?: Record<string, string>,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fieldErrors = fieldErrors
  }
}

type FailureHandler = () => void

/** A pessoa saiu da organização aberta, ou ela foi suspensa ou excluída. */
const ORGANIZATION_LOST: ErrorCode[] = [
  'ORGANIZATION_NOT_FOUND',
  'ORGANIZATION_BLOCKED',
]

let unauthorizedHandler: FailureHandler | null = null
let organizationLostHandler: FailureHandler | null = null
let requestOrganization: string | null = null

/** A organização da URL aberta nesta aba do navegador; toda requisição daqui em diante age nela. */
export function setRequestOrganization(id: string | null): void {
  requestOrganization = id
}

/** O cabeçalho da organização, para chamadas que não passam por `apiFetch` (leitura em stream). */
export function organizationHeaders(): Record<string, string> {
  return requestOrganization
    ? { [ORGANIZATION_HEADER]: requestOrganization }
    : {}
}

/** Registra quem reage à perda da organização aberta; devolve a função que remove o registro. */
export function onOrganizationLost(handler: FailureHandler): () => void {
  organizationLostHandler = handler
  return () => {
    if (organizationLostHandler === handler) organizationLostHandler = null
  }
}

/** Registra quem reage a um 401; devolve a função que remove o registro. */
export function onUnauthorized(handler: FailureHandler): () => void {
  unauthorizedHandler = handler
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null
  }
}

/** Avisa quem reage a um 401, para chamadas que não passam por `apiFetch` (leitura em stream). */
export function notifyUnauthorizedHandler(): void {
  unauthorizedHandler?.()
}

export interface ApiFetchInit extends Omit<RequestInit, 'body'> {
  /** Corpo da requisição, enviado como JSON. */
  body?: unknown
  /** Quando false, um 401 não chama `onUnauthorized` (login e consulta da sessão). */
  notifyUnauthorized?: boolean
}

export async function apiFetch<T = void>(
  path: string,
  init: ApiFetchInit = {},
): Promise<T> {
  const { body, notifyUnauthorized = true, headers, ...rest } = init
  let response: Response
  try {
    response = await fetch(new URL(path, window.location.origin), {
      ...rest,
      credentials: 'include',
      headers: {
        ...organizationHeaders(),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'INTERNAL_ERROR', MESSAGES.serverUnreachable)
  }

  if (response.ok) {
    if (response.status === 204) return undefined as T
    return (await response.json()) as T
  }

  if (response.status === 401 && notifyUnauthorized) unauthorizedHandler?.()

  throw await apiErrorOf(response)
}

/** O erro da API como `ApiError`; avisa quando a organização aberta deixou de valer para a pessoa. */
export async function apiErrorOf(response: Response): Promise<ApiError> {
  let error: Partial<ApiErrorBody> = {}
  try {
    error = await response.json()
  } catch {
    // corpo ausente ou que não é JSON: vale a mensagem genérica
  }
  if (error.code && ORGANIZATION_LOST.includes(error.code)) {
    organizationLostHandler?.()
  }
  return new ApiError(
    response.status,
    error.code ?? 'INTERNAL_ERROR',
    error.message ?? MESSAGES.internalError,
    error.fieldErrors,
  )
}

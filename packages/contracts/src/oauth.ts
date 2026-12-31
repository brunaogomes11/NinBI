import { z } from 'zod'

/** Escopo único do MCP do NinBI: o poder vem do papel do usuário (AD-141). */
export const OAUTH_SCOPE = 'ninbi'

/** Parâmetros da requisição de autorização (OAuth 2.1, PKCE S256), lidos da URL da página de consentimento. */
export const oauthAuthorizeParamsSchema = z.object({
  client_id: z.string().min(1).max(2048),
  redirect_uri: z.string().min(1).max(2048),
  response_type: z.literal('code'),
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43,128}$/),
  code_challenge_method: z.literal('S256'),
  state: z.string().max(2048).optional(),
  scope: z.string().max(512).optional(),
  resource: z.string().max(2048).optional(),
})
export type OAuthAuthorizeParams = z.infer<typeof oauthAuthorizeParamsSchema>

export const oauthAuthorizeDecisionSchema = oauthAuthorizeParamsSchema.extend({
  decision: z.enum(['allow', 'deny']),
  /** Organização que o aplicativo vai alcançar; obrigatória para autorizar (TROCA-07). */
  organizationId: z.uuid().optional(),
})
export type OAuthAuthorizeDecision = z.infer<
  typeof oauthAuthorizeDecisionSchema
>

export interface OAuthAuthorizeInfoDto {
  clientId: string
  clientName: string
  /** Origem do endereço de retorno, para o usuário conferir para onde volta. */
  redirectOrigin: string
  userName: string
}

export interface OAuthAuthorizeResultDto {
  redirectUrl: string
}

/** Um aplicativo autorizado (grant ativo) na aba "Aplicativos" (MCPS-08). */
export interface AuthorizedAppDto {
  id: string
  clientId: string
  clientName: string
  userId: string
  userName: string
  createdAt: string
  lastUsedAt: string | null
}

export interface McpInfoDto {
  enabled: boolean
  /** `<NINBI_PUBLIC_URL>/mcp`, ou nulo com o MCP desligado. */
  url: string | null
}

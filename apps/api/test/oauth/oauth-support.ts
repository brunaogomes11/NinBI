import { createHash, randomBytes } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import {
  Client,
  StreamableHTTPClientTransport,
} from '@modelcontextprotocol/client'
import type { INestApplication } from '@nestjs/common'
import type { Role } from '@ninbi/contracts'
import request from 'supertest'
import { expect } from 'vitest'
import { CIMD_FETCHER, type CimdFetcher } from '../../src/oauth/cimd-fetcher'
import { OAUTH_CONFIG, type OAuthConfig } from '../../src/oauth/oauth-config'
import { TEST_ORGANIZATION_ID } from '../db'
import { createTestApp, type TestAppOptions } from '../harness'
import { signInAs } from '../support/sign-in'

export const REDIRECT_URI = 'http://127.0.0.1:33418/callback'

/** Documentos CIMD servidos em memória, por URL. */
export class FakeCimdFetcher implements CimdFetcher {
  readonly documents = new Map<string, unknown>()
  readonly calls: string[] = []

  async fetch(url: string): Promise<unknown> {
    this.calls.push(url)
    if (!this.documents.has(url)) throw new Error('não encontrado')
    return this.documents.get(url)
  }
}

/** App de teste ouvindo numa porta real, com `NINBI_PUBLIC_URL` igual ao próprio endereço. */
export async function createOAuthApp(
  options: TestAppOptions & { publicUrl?: string | null } = {},
) {
  const config: OAuthConfig = { publicUrl: null }
  const cimd = new FakeCimdFetcher()
  const ctx = await createTestApp({
    ...options,
    overrides: [
      { provide: OAUTH_CONFIG, useValue: config },
      { provide: CIMD_FETCHER, useValue: cimd },
      ...(options.overrides ?? []),
    ],
  })
  // O SDK compara `expiresAt` do token com a hora real: o relógio falso parte de agora.
  ctx.clock.advance(Date.now() - ctx.clock.now().getTime())
  await ctx.app.listen(0, '127.0.0.1')
  const port = (ctx.app.getHttpServer().address() as AddressInfo).port
  const baseUrl = `http://127.0.0.1:${port}`
  config.publicUrl =
    options.publicUrl === undefined ? baseUrl : options.publicUrl
  return { ...ctx, config, cimd, baseUrl, resource: `${baseUrl}/mcp` }
}

export function pkce() {
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  return { verifier, challenge }
}

export async function registerClient(
  app: INestApplication,
  body: Record<string, unknown> = {},
): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/api/oauth/register')
    .send({
      client_name: 'Cliente de teste',
      redirect_uris: [REDIRECT_URI],
      ...body,
    })
  expect(res.status).toBe(201)
  return res.body.client_id as string
}

export function authorizeParams(
  clientId: string,
  challenge: string,
  extra: Record<string, string> = {},
) {
  return {
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'estado-123',
    organizationId: TEST_ORGANIZATION_ID,
    ...extra,
  }
}

/** Autoriza pela sessão do agente e devolve o código do redirect. */
export async function authorize(
  agent: request.Agent,
  params: Record<string, string>,
): Promise<string> {
  const res = await agent
    .post('/api/oauth/authorize')
    .send({ ...params, decision: 'allow' })
  expect(res.status).toBe(200)
  const url = new URL(res.body.redirectUrl)
  expect(url.searchParams.get('state')).toBe(params.state)
  return url.searchParams.get('code') as string
}

export async function exchangeCode(
  app: INestApplication,
  input: {
    code: string
    clientId: string
    verifier: string
    redirectUri?: string
    resource?: string
  },
) {
  return request(app.getHttpServer())
    .post('/api/oauth/token')
    .type('form')
    .send({
      grant_type: 'authorization_code',
      code: input.code,
      client_id: input.clientId,
      code_verifier: input.verifier,
      redirect_uri: input.redirectUri ?? REDIRECT_URI,
      ...(input.resource ? { resource: input.resource } : {}),
    })
}

/** Login, registro, autorização e troca do código: tokens de um usuário do papel pedido. */
export async function tokensFor(
  ctx: Awaited<ReturnType<typeof createOAuthApp>>,
  role: Role,
  email = `${role.toLowerCase()}@x.com`,
) {
  const { user, agent } = await signInAs(ctx.app, ctx.db, role, email)
  const clientId = await registerClient(ctx.app)
  const { verifier, challenge } = pkce()
  const code = await authorize(
    agent,
    authorizeParams(clientId, challenge, { resource: ctx.resource }),
  )
  const res = await exchangeCode(ctx.app, {
    code,
    clientId,
    verifier,
    resource: ctx.resource,
  })
  expect(res.status).toBe(200)
  return {
    user,
    agent,
    clientId,
    accessToken: res.body.access_token as string,
    refreshToken: res.body.refresh_token as string,
  }
}

/** Cliente MCP real (`@modelcontextprotocol/client`) com o token no cabeçalho. */
export async function connectMcp(
  resource: string,
  accessToken: string,
): Promise<Client> {
  const client = new Client({ name: 'teste', version: '1.0.0' })
  const transport = new StreamableHTTPClientTransport(new URL(resource), {
    requestInit: { headers: { Authorization: `Bearer ${accessToken}` } },
  })
  await client.connect(transport)
  return client
}

/** O JSON de um resultado de ferramenta: `structuredContent` ou o texto. */
export function toolJson(result: unknown): Record<string, unknown> {
  const value = result as {
    structuredContent?: Record<string, unknown>
    content?: { type: string; text?: string }[]
  }
  if (value.structuredContent) return value.structuredContent
  const text = value.content?.find((item) => item.type === 'text')?.text
  return text ? (JSON.parse(text) as Record<string, unknown>) : {}
}

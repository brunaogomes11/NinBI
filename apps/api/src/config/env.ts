import { isIP } from 'node:net'
import { z } from 'zod'

export const DEFAULT_MAP_TILE_URL =
  'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

const queryLimitsSchema = z.object({
  NINBI_QUERY_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  NINBI_QUERY_MAX_ROWS: z.coerce.number().int().positive().default(5_000),
})

const mapConfigSchema = z.object({
  NINBI_MAP_TILE_URL: z
    .string()
    .default(DEFAULT_MAP_TILE_URL)
    .refine(
      (url) => ['{z}', '{x}', '{y}'].every((token) => url.includes(token)),
      'NINBI_MAP_TILE_URL deve conter {z}, {x} e {y}',
    ),
  NINBI_MAP_ATTRIBUTION: z.string().default('© OpenStreetMap'),
})

/** Endereço público do NinBI (AD-142): origem http(s), sem caminho, sem barra no fim. Vazio desliga o MCP. */
const publicUrlSchema = z.object({
  NINBI_PUBLIC_URL: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value : null))
    .refine((value) => {
      if (value === null) return true
      try {
        const url = new URL(value)
        return (
          (url.protocol === 'https:' || url.protocol === 'http:') &&
          url.origin === value &&
          !url.username &&
          !url.password
        )
      } catch {
        return false
      }
    }, 'NINBI_PUBLIC_URL deve ser só a origem http(s), sem caminho nem barra no fim (ex.: https://bi.empresa.com)'),
})

/** Cada organização no próprio subdomínio (SUB-01). Pede DNS e certificado curinga. */
const tenantSubdomainsSchema = z.object({
  NINBI_TENANT_SUBDOMAINS: z
    .enum(
      ['true', 'false', ''],
      'NINBI_TENANT_SUBDOMAINS deve ser true ou false',
    )
    .default('false')
    .transform((value) => value === 'true'),
})

/** `bi.empresa.com` aceita subdomínios; um IP e `localhost`, não. */
function acceptsSubdomains(publicUrl: string): boolean {
  const { hostname } = new URL(publicUrl)
  return (
    hostname.includes('.') && !hostname.includes(':') && isIP(hostname) === 0
  )
}

const NAMED_PROXIES = new Set(['loopback', 'linklocal', 'uniquelocal'])

function isProxyEntry(entry: string): boolean {
  if (NAMED_PROXIES.has(entry)) return true
  const [address, bits, ...rest] = entry.split('/')
  if (rest.length || !address || isIP(address) === 0) return false
  if (bits === undefined) return true
  const max = isIP(address) === 4 ? 32 : 128
  return /^\d+$/.test(bits) && Number(bits) <= max
}

/**
 * Proxies confiáveis para ler o IP do cliente de `X-Forwarded-For` (limites por IP do OAuth).
 * Vazio: ninguém, o IP é o da conexão. Número: quantos proxies à frente. Lista: endereços,
 * redes (CIDR) ou loopback/linklocal/uniquelocal. `true` é recusado: aceitaria cabeçalho forjado.
 */
const trustProxySchema = z.object({
  NINBI_TRUST_PROXY: z
    .string()
    .optional()
    .transform((value, ctx): number | string[] | false => {
      const trimmed = value?.trim() ?? ''
      if (!trimmed) return false
      if (/^\d+$/.test(trimmed)) return Number(trimmed)
      const entries = trimmed.split(',').map((entry) => entry.trim())
      if (entries.every(isProxyEntry)) return entries
      ctx.addIssue({
        code: 'custom',
        message:
          'NINBI_TRUST_PROXY deve ser o número de proxies à frente (ex.: 1) ou uma lista de endereços e redes (ex.: loopback, 10.0.0.0/8)',
      })
      return z.NEVER
    }),
})

const HOST_NAME = /^[a-z0-9_]([a-z0-9_.-]*[a-z0-9_])?$/i

function isNetworkEntry(entry: string): boolean {
  return !NAMED_PROXIES.has(entry) && isProxyEntry(entry)
}

/**
 * Destinos internos que as conexões podem usar (SEG-01): nomes, endereços ou
 * redes (CIDR), separados por vírgula. Vazio: nenhum.
 */
const allowedPrivateHostsSchema = z.object({
  NINBI_ALLOWED_PRIVATE_HOSTS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean),
    )
    .refine(
      (entries) =>
        entries.every(
          (entry) =>
            isNetworkEntry(entry) ||
            // Só dígitos e pontos é um IP mal escrito, não um nome.
            (HOST_NAME.test(entry) && !/^[\d.]+$/.test(entry)),
        ),
      'NINBI_ALLOWED_PRIVATE_HOSTS deve ser uma lista de nomes, endereços ou redes, sem porta (ex.: meu-banco, 10.0.0.0/8)',
    ),
})

/** Quantas organizações cada pessoa pode criar; ser membro não tem limite (TROCA-05). */
const maxOrganizationsSchema = z.object({
  NINBI_USER_MAX_ORGS: z.coerce.number().int().positive().default(3),
})

/** O quanto cada organização pode usar, igual para todas (SEG-03, SEG-04). */
const organizationLimitsSchema = z.object({
  NINBI_ORG_MAX_MEMBERS: z.coerce.number().int().positive().default(25),
  NINBI_ORG_MAX_CONNECTIONS: z.coerce.number().int().positive().default(10),
  NINBI_ORG_MAX_DASHBOARDS: z.coerce.number().int().positive().default(100),
  NINBI_ORG_MAX_CONCURRENT_QUERIES: z.coerce
    .number()
    .int()
    .positive()
    .default(10),
})

const EMAIL = z.email()

/** `endereco@exemplo.com` ou `Nome <endereco@exemplo.com>`. */
function isSender(value: string): boolean {
  const address = /^[^<>]*<([^<>]+)>$/.exec(value)?.[1] ?? value
  return EMAIL.safeParse(address).success
}

function isSmtpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return /^smtps?:$/.test(url.protocol) && url.hostname !== ''
  } catch {
    return false
  }
}

/** Texto obrigatório: ausente e vazio, como o compose repassa, dizem a mesma coisa (SEG-06). */
const required = (name: string, hint: string) =>
  z
    .string()
    .optional()
    .transform((value) => value?.trim() ?? '')
    .refine((value) => value !== '', `${name} não definida: ${hint}`)

/** Servidor e remetente dos e-mails de cadastro, convite e senha (SEG-06). */
const mailSchema = z.object({
  NINBI_SMTP_URL: required(
    'NINBI_SMTP_URL',
    'informe o servidor de e-mail (ex.: smtps://usuario:senha@smtp.exemplo.com:465)',
  ).refine(
    (value) => value === '' || isSmtpUrl(value),
    // Sem repetir o valor: ele leva a senha.
    'NINBI_SMTP_URL deve começar com smtp:// ou smtps:// e ter o servidor',
  ),
  NINBI_MAIL_FROM: required(
    'NINBI_MAIL_FROM',
    'informe o remetente dos e-mails',
  ).refine(
    (value) => value === '' || isSender(value),
    'NINBI_MAIL_FROM deve ser um e-mail ou Nome <e-mail>',
  ),
})

const signupConfigSchema = z.object({
  /** Fechado até o operador abrir: deixar estranhos criarem conta é decisão dele. */
  NINBI_SIGNUP_ENABLED: z
    .enum(['true', 'false', ''], 'NINBI_SIGNUP_ENABLED deve ser true ou false')
    .default('false')
    .transform((value) => value === 'true'),
  NINBI_PLATFORM_ADMINS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((entry) => entry.trim().toLowerCase())
        .filter(Boolean),
    )
    .refine(
      (entries) => entries.every((entry) => EMAIL.safeParse(entry).success),
      'NINBI_PLATFORM_ADMINS deve ser uma lista de e-mails separados por vírgula',
    ),
})

const PUBLIC_URL_MISSING =
  'NINBI_PUBLIC_URL não definida: informe o endereço do NinBI, usado nos links dos e-mails (ex.: https://bi.empresa.com)'

const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(8080),
    DATABASE_URL: z.string().min(1),
    NINBI_ENCRYPTION_KEY: z.string().min(1),
    NINBI_COOKIE_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    WEB_DIST_DIR: z.string().min(1).optional(),
    ...queryLimitsSchema.shape,
    ...mapConfigSchema.shape,
    ...publicUrlSchema.shape,
    ...tenantSubdomainsSchema.shape,
    ...trustProxySchema.shape,
    ...allowedPrivateHostsSchema.shape,
    ...maxOrganizationsSchema.shape,
    ...organizationLimitsSchema.shape,
    ...mailSchema.shape,
    ...signupConfigSchema.shape,
  })
  .superRefine((env, ctx) => {
    if (env.NINBI_PUBLIC_URL === null) {
      ctx.addIssue({ code: 'custom', message: PUBLIC_URL_MISSING })
    } else if (
      env.NINBI_PUBLIC_URL.startsWith('https:') &&
      !env.NINBI_COOKIE_SECURE
    ) {
      ctx.addIssue({
        code: 'custom',
        message:
          'NINBI_COOKIE_SECURE deve ser true quando NINBI_PUBLIC_URL é https',
      })
    }
    if (
      env.NINBI_TENANT_SUBDOMAINS &&
      env.NINBI_PUBLIC_URL !== null &&
      !acceptsSubdomains(env.NINBI_PUBLIC_URL)
    ) {
      ctx.addIssue({
        code: 'custom',
        message:
          'NINBI_TENANT_SUBDOMAINS precisa de um domínio em NINBI_PUBLIC_URL, não de um IP ou localhost',
      })
    }
  })

export type Env = z.infer<typeof envSchema>

const KEY_BYTES = 32

/** Lê a chave de cifra (base64 de 32 bytes); lança com a mensagem que vai ao log de inicialização. */
export function loadEncryptionKey(
  source: NodeJS.ProcessEnv = process.env,
): Buffer {
  const raw = source.NINBI_ENCRYPTION_KEY
  if (raw === undefined || raw.trim() === '') {
    throw new Error('NINBI_ENCRYPTION_KEY não definida')
  }
  const key = Buffer.from(raw.trim(), 'base64')
  if (key.length !== KEY_BYTES) {
    throw new Error('NINBI_ENCRYPTION_KEY deve ter 32 bytes em base64')
  }
  return key
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  loadEncryptionKey(source)
  const parsed = envSchema.safeParse(source)
  if (parsed.success) return parsed.data
  throw new Error(
    parsed.error.issues
      .map(({ path, message, code }) =>
        code === 'custom' ? message : `${path.join('.')}: ${message}`,
      )
      .join('\n'),
  )
}

/** Prazo e limite de linhas das consultas; lê só as duas variáveis, sem exigir o resto do ambiente. */
export function loadQueryLimits(source: NodeJS.ProcessEnv = process.env): {
  timeoutMs: number
  maxRows: number
} {
  const env = queryLimitsSchema.parse(source)
  return {
    timeoutMs: env.NINBI_QUERY_TIMEOUT_MS,
    maxRows: env.NINBI_QUERY_MAX_ROWS,
  }
}

/** Endereço dos tiles e atribuição do mapa; lê só as duas variáveis, sem exigir o resto do ambiente. */
export function loadMapConfig(source: NodeJS.ProcessEnv = process.env): {
  tileUrl: string
  attribution: string
} {
  const env = mapConfigSchema.parse(source)
  return {
    tileUrl: env.NINBI_MAP_TILE_URL,
    attribution: env.NINBI_MAP_ATTRIBUTION,
  }
}

/** Endereço público do NinBI para o MCP e o OAuth; nulo quando a variável não foi definida. */
export function loadPublicUrl(
  source: NodeJS.ProcessEnv = process.env,
): string | null {
  return publicUrlSchema.parse(source).NINBI_PUBLIC_URL
}

/** O endereço principal, quando cada organização tem o próprio subdomínio; senão, nulo. */
export function loadTenantSite(
  source: NodeJS.ProcessEnv = process.env,
): { url: string; hostname: string } | null {
  if (source.NINBI_TENANT_SUBDOMAINS !== 'true') return null
  const url = loadPublicUrl(source)
  return url ? { url, hostname: new URL(url).hostname } : null
}

/** Valor para `trust proxy` do Express; `false` quando a variável não foi definida. */
export function loadTrustProxy(
  source: NodeJS.ProcessEnv = process.env,
): number | string[] | false {
  return trustProxySchema.parse(source).NINBI_TRUST_PROXY
}

/** Nomes, endereços e redes internas que o operador liberou para as conexões. */
export function loadAllowedPrivateHosts(
  source: NodeJS.ProcessEnv = process.env,
): string[] {
  return allowedPrivateHostsSchema.parse(source).NINBI_ALLOWED_PRIVATE_HOSTS
}

export function loadMaxOrganizationsPerUser(
  source: NodeJS.ProcessEnv = process.env,
): number {
  return maxOrganizationsSchema.parse(source).NINBI_USER_MAX_ORGS
}

export function loadMailConfig(source: NodeJS.ProcessEnv = process.env): {
  smtpUrl: string
  from: string
} {
  const env = mailSchema.parse(source)
  return { smtpUrl: env.NINBI_SMTP_URL, from: env.NINBI_MAIL_FROM }
}

/** Endereço dos links e quem pode criar conta (CONTA-09). */
export function loadAccountConfig(source: NodeJS.ProcessEnv = process.env): {
  publicUrl: string
  signupEnabled: boolean
  platformAdmins: string[]
} {
  const publicUrl = loadPublicUrl(source)
  if (!publicUrl) throw new Error(PUBLIC_URL_MISSING)
  const env = signupConfigSchema.parse(source)
  return {
    publicUrl,
    signupEnabled: env.NINBI_SIGNUP_ENABLED,
    platformAdmins: env.NINBI_PLATFORM_ADMINS,
  }
}

export interface OrganizationLimitsConfig {
  members: number
  connections: number
  dashboards: number
  /** Consultas em andamento ao mesmo tempo. */
  queries: number
}

export function loadOrganizationLimits(
  source: NodeJS.ProcessEnv = process.env,
): OrganizationLimitsConfig {
  const env = organizationLimitsSchema.parse(source)
  return {
    members: env.NINBI_ORG_MAX_MEMBERS,
    connections: env.NINBI_ORG_MAX_CONNECTIONS,
    dashboards: env.NINBI_ORG_MAX_DASHBOARDS,
    queries: env.NINBI_ORG_MAX_CONCURRENT_QUERIES,
  }
}

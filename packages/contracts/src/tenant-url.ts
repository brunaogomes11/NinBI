/**
 * Com subdomínios, cada organização abre em `<slug>.<endereço do NinBI>`. O endereço principal
 * fica com o login, os links dos e-mails e o servidor MCP.
 */
export function organizationUrl(siteUrl: string, slug: string): string {
  return siteUrl.replace('://', `://${slug}.`)
}

/** O slug no host, ou nulo no endereço principal e em qualquer outro. Compare hosts com ou sem porta, os dois iguais. */
export function slugOfHost(host: string, siteHost: string): string | null {
  const suffix = `.${siteHost.toLowerCase()}`
  const name = host.toLowerCase()
  if (!name.endsWith(suffix)) return null
  const slug = name.slice(0, -suffix.length)
  return slug && !slug.includes('.') ? slug : null
}

/** Nomes que não viram endereço de organização: são do serviço ou parecem ser. */
export const RESERVED_SLUGS: readonly string[] = [
  'admin',
  'api',
  'app',
  'auth',
  'ftp',
  'login',
  'mail',
  'mcp',
  'ninbi',
  'plataforma',
  'smtp',
  'static',
  'status',
  'suporte',
  'www',
]

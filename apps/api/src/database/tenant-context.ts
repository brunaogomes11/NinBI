import { AsyncLocalStorage } from 'node:async_hooks'

interface TenantScope {
  organizationId: string | null
}

const scopes = new AsyncLocalStorage<TenantScope>()

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Abre o escopo de uma requisição, ainda sem organização: até `enterOrganization`, o banco
 * devolve zero linhas das tabelas de organização (ORG-04).
 */
export function openTenantScope<T>(run: () => T): T {
  return scopes.run({ organizationId: null }, run)
}

/**
 * Define a organização do escopo aberto. Altera o escopo em vez de criar outro porque um guard
 * não consegue passar um contexto novo para quem roda depois dele.
 */
export function enterOrganization(organizationId: string): void {
  const scope = scopes.getStore()
  if (!scope) throw new Error('nenhum escopo de organização aberto')
  scope.organizationId = organizationId
}

/** Nulo no escopo sem organização; `undefined` fora de qualquer escopo. */
export function currentOrganizationId(): string | null | undefined {
  return scopes.getStore()?.organizationId
}

/** A organização como vai ao log: o id, ou `-` onde não há uma (SEG-05). */
export function organizationLogField(): string {
  return `org=${currentOrganizationId() ?? '-'}`
}

/** Papel sem superusuário e que não é dono das tabelas: só com ele o RLS vale. */
export const APP_ROLE = 'ninbi_app'

/** Comandos que põem a transação aberta dentro da organização. Sem ela, nenhuma linha aparece. */
export function tenantPrelude(
  organizationId: string | null | undefined,
): string {
  if (organizationId && !UUID_PATTERN.test(organizationId)) {
    throw new Error('organização inválida')
  }
  return `SET LOCAL ROLE ${APP_ROLE}; SELECT set_config('app.organization_id', '${organizationId ?? ''}', true)`
}

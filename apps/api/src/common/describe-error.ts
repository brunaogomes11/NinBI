import { DrizzleQueryError } from 'drizzle-orm'

/**
 * O erro como vai ao log. A mensagem do drizzle traz os parâmetros da consulta, que podem ser um
 * e-mail ou o hash de uma senha, e a do PostgreSQL às vezes repete o valor recusado: de um erro
 * de consulta ficam só o código, a restrição e o SQL, que usa `$1` no lugar dos valores.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return 'erro desconhecido'
  if (!(error instanceof DrizzleQueryError)) return error.message
  const cause = error.cause as
    | (Error & { code?: string; constraint?: string })
    | undefined
  // Sem código, a falha é da conexão, não do banco: a mensagem não tem valores.
  const reason = cause?.code ?? cause?.message ?? '-'
  return `query failed code=${reason} constraint=${cause?.constraint ?? '-'} query=${error.query}`
}

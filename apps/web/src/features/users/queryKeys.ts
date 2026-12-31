export const USERS_QUERY_KEY = ['users'] as const
/** Dentro de `users`: quem recarrega os membros recarrega também a contagem. */
export const MEMBER_USAGE_QUERY_KEY = [...USERS_QUERY_KEY, 'usage'] as const

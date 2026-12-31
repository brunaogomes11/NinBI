import { and, asc, eq } from 'drizzle-orm'
import { memberships, type users } from '../database/schema'

/** Junção que só deixa passar quem é membro ativo de alguma organização. */
export function activeMembershipOf(userId: typeof users.id) {
  return and(eq(memberships.userId, userId), eq(memberships.status, 'ACTIVE'))
}

/** Enquanto a requisição não escolhe a organização (fase 2), vale a mais antiga da pessoa. */
export const oldestMembership = [
  asc(memberships.createdAt),
  asc(memberships.organizationId),
]

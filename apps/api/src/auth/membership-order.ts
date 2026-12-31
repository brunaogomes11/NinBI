import { asc } from 'drizzle-orm'
import { memberships } from '../database/schema'

/** A ordem em que as organizações de uma pessoa aparecem. */
export const oldestMembership = [
  asc(memberships.createdAt),
  asc(memberships.organizationId),
]

import { MESSAGES, type OrganizationBlock } from '@ninbi/contracts'
import { AppError } from '../common/app-error'

interface BlockColumns {
  suspendedAt: Date | null
  deleteAfter: Date | null
}

/** Por que a organização está fechada para os membros, ou nulo quando está aberta. */
export function blockOf({
  suspendedAt,
  deleteAfter,
}: BlockColumns): OrganizationBlock | null {
  if (deleteAfter) {
    return { reason: 'DELETING', deletesAt: deleteAfter.toISOString() }
  }
  return suspendedAt ? { reason: 'SUSPENDED' } : null
}

export function assertOpen(columns: BlockColumns): void {
  const blocked = blockOf(columns)
  if (!blocked) return
  throw new AppError(
    403,
    'ORGANIZATION_BLOCKED',
    blocked.reason === 'DELETING'
      ? MESSAGES.organizationDeleting
      : MESSAGES.organizationSuspended,
  )
}

import { Inject, Injectable, Logger } from '@nestjs/common'
import { MESSAGES } from '@ninbi/contracts'
import { and, eq, exists, lte } from 'drizzle-orm'
import { AppError } from '../common/app-error'
import { Clock } from '../common/clock'
import { describeError } from '../common/describe-error'
import { type AppDatabase, SYSTEM_DB } from '../database/database.module'
import { dashboards, memberships, organizations } from '../database/schema'

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export const DELETION_DELAY_MS = 7 * 24 * 60 * 60 * 1000

/** O que o Admin faz com a própria organização: nome e exclusão (CONF-01 a CONF-03). */
@Injectable()
export class OrganizationLifecycleService {
  private readonly logger = new Logger('Organizations')

  constructor(
    @Inject(SYSTEM_DB) private readonly db: AppDatabase,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  /** O slug fica: mudar o endereço quebraria os links que as pessoas guardaram. */
  async rename(organizationId: string, name: string): Promise<void> {
    await this.db
      .update(organizations)
      .set({ name })
      .where(eq(organizations.id, organizationId))
  }

  /** Fecha a organização agora e marca a exclusão. O nome digitado confirma que é esta. */
  async requestDeletion(
    organizationId: string,
    userId: string,
    name: string,
  ): Promise<void> {
    const [marked] = await this.db
      .update(organizations)
      .set({
        deleteAfter: new Date(this.clock.now().getTime() + DELETION_DELAY_MS),
      })
      .where(
        and(eq(organizations.id, organizationId), eq(organizations.name, name)),
      )
      .returning()
    if (!marked) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        MESSAGES.organizationNameMismatch,
        { name: MESSAGES.organizationNameMismatch },
      )
    }
    this.logger.log(
      `organization deletion requested org=${organizationId} user=${userId}`,
    )
  }

  /** Qualquer Admin dela desfaz até o dia. Para os demais, a organização não existe. */
  async cancelDeletion(organizationId: string, userId: string): Promise<void> {
    if (!UUID_PATTERN.test(organizationId)) throw notFound()
    const [canceled] = await this.db
      .update(organizations)
      .set({ deleteAfter: null })
      .where(
        and(
          eq(organizations.id, organizationId),
          exists(
            this.db
              .select({ id: memberships.userId })
              .from(memberships)
              .where(
                and(
                  eq(memberships.organizationId, organizations.id),
                  eq(memberships.userId, userId),
                  eq(memberships.role, 'ADMIN'),
                  eq(memberships.status, 'ACTIVE'),
                ),
              ),
          ),
        ),
      )
      .returning()
    if (!canceled) throw notFound()
    this.logger.log(
      `organization deletion canceled org=${organizationId} user=${userId}`,
    )
  }

  /** Apaga as que passaram do prazo; as contas das pessoas ficam. Uma que falhe não segura as outras. */
  async purge(): Promise<void> {
    const due = await this.db
      .select({ id: organizations.id })
      .from(organizations)
      .where(this.pastDeadline())
    for (const { id } of due) {
      try {
        await this.delete(id)
      } catch (error) {
        this.logger.error(
          `organization deletion failed org=${id} error=${describeError(error)}`,
        )
      }
    }
  }

  private async delete(id: string): Promise<void> {
    const deleted = await this.db.transaction(async (tx) => {
      // Um Admin pode ter cancelado neste instante.
      const [row] = await tx
        .select({ id: organizations.id })
        .from(organizations)
        .where(and(eq(organizations.id, id), this.pastDeadline()))
        .for('update')
      if (!row) return false
      // Dashboards primeiro: os compartilhamentos e os donos deles seguram os membros.
      await tx.delete(dashboards).where(eq(dashboards.organizationId, id))
      await tx.delete(organizations).where(eq(organizations.id, id))
      return true
    })
    if (deleted) this.logger.log(`organization deleted org=${id}`)
  }

  private pastDeadline() {
    return lte(organizations.deleteAfter, this.clock.now())
  }
}

function notFound(): AppError {
  return new AppError(
    404,
    'ORGANIZATION_NOT_FOUND',
    MESSAGES.organizationNotFound,
  )
}

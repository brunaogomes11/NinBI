import { Inject, Injectable } from '@nestjs/common'
import type {
  SidebarDashboardNode,
  SidebarDto,
  SidebarGroupNode,
  SidebarLayoutInput,
} from '@ninbi/contracts'
import { eq, inArray } from 'drizzle-orm'
import type { SessionUser } from '../auth/session.service'
import { Clock } from '../common/clock'
import {
  DashboardAccessService,
  managesDashboard,
} from '../dashboard-access/dashboard-access.service'
import { type AppDatabase, DB } from '../database/database.module'
import { dashboards, sidebarLayouts } from '../database/schema'

const EMPTY_LAYOUT: SidebarLayoutInput = { items: [] }

@Injectable()
export class SidebarService {
  constructor(
    @Inject(DB) private readonly db: AppDatabase,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(DashboardAccessService)
    private readonly access: DashboardAccessService,
  ) {}

  async get(user: SessionUser): Promise<SidebarDto> {
    const [row] = await this.db
      .select()
      .from(sidebarLayouts)
      .where(eq(sidebarLayouts.userId, user.id))
    const layout = row?.layout ?? EMPTY_LAYOUT
    const reachable = new Set(await this.access.sidebarDashboardIds(user))
    const kept = prune(layout, reachable)
    // ACL-09: ids que o usuário não alcança mais saem do documento gravado.
    if (row && countIds(kept) < countIds(layout)) {
      await this.write(user, kept)
    }
    return this.assemble(user, kept)
  }

  /** Substitui o documento do usuário; a última gravação vale (SIDE-17). */
  async save(
    user: SessionUser,
    layout: SidebarLayoutInput,
  ): Promise<SidebarDto> {
    const reachable = new Set(await this.access.sidebarDashboardIds(user))
    const kept = prune(layout, reachable)
    await this.write(user, kept)
    return this.assemble(user, kept)
  }

  private async write(
    user: SessionUser,
    layout: SidebarLayoutInput,
  ): Promise<void> {
    const updatedAt = this.clock.now()
    await this.db
      .insert(sidebarLayouts)
      .values({ userId: user.id, layout, updatedAt })
      .onConflictDoUpdate({
        target: [sidebarLayouts.organizationId, sidebarLayouts.userId],
        set: { layout, updatedAt },
      })
  }

  /**
   * Cruza o documento gravado com o que o usuário alcança hoje: tira os que sumiram,
   * acrescenta no fim, soltos, os próprios que faltam, separa os compartilhados que
   * o usuário ainda não organizou em `shared` (AD-051) e põe o nome e o ícone atuais (AD-042, AD-155).
   */
  private async assemble(
    user: SessionUser,
    layout: SidebarLayoutInput,
  ): Promise<SidebarDto> {
    const reachableIds = await this.access.sidebarDashboardIds(user)
    const sharedIds = new Set(await this.access.sharedDashboardIds(user))
    const found = new Map<string, SidebarDashboardNode>()
    if (reachableIds.length) {
      const rows = await this.db
        .select({
          id: dashboards.id,
          name: dashboards.name,
          icon: dashboards.icon,
          ownerId: dashboards.ownerId,
        })
        .from(dashboards)
        .where(inArray(dashboards.id, reachableIds))
      for (const { ownerId, ...row } of rows) {
        found.set(row.id, {
          type: 'dashboard',
          ...row,
          canChangeIcon: managesDashboard(user, ownerId),
        })
      }
    }

    const placed = new Set<string>()
    const node = (id: string): SidebarDashboardNode[] => {
      const dashboard = found.get(id)
      if (!dashboard || placed.has(id)) return []
      placed.add(id)
      return [dashboard]
    }

    const items: SidebarDto['items'] = layout.items.flatMap(
      (item): SidebarDto['items'] => {
        if (item.type === 'dashboard') return node(item.id)
        const group: SidebarGroupNode = {
          type: 'group',
          id: item.id,
          name: item.name,
          icon: item.icon ?? null,
          items: item.items.flatMap((child) => node(child.id)),
        }
        return [group]
      },
    )
    const shared: SidebarDashboardNode[] = []
    for (const id of reachableIds) {
      if (sharedIds.has(id)) shared.push(...node(id))
      else items.push(...node(id))
    }
    return { items, shared }
  }
}

/** Tira do documento os dashboards que o usuário não alcança. */
function prune(
  layout: SidebarLayoutInput,
  reachable: Set<string>,
): SidebarLayoutInput {
  return {
    items: layout.items.flatMap((item): SidebarLayoutInput['items'] => {
      if (item.type === 'dashboard') {
        return reachable.has(item.id) ? [item] : []
      }
      return [
        {
          ...item,
          items: item.items.filter((child) => reachable.has(child.id)),
        },
      ]
    }),
  }
}

function countIds(layout: SidebarLayoutInput): number {
  return layout.items.reduce(
    (total, item) =>
      total + (item.type === 'dashboard' ? 1 : item.items.length),
    0,
  )
}

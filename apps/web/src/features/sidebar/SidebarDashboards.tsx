import {
  can,
  MESSAGES,
  type SidebarDashboardNode,
  type SidebarGroupNode,
  type SidebarIcon,
} from '@ninbi/contracts'
import { FolderPlus, Plus, RotateCw } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useSaveSidebar, useSidebar } from '@/features/dashboards/api'
import { NewDashboardDialog } from '@/features/dashboards/NewDashboardDialog'
import { useMember } from '@/features/organizations/organization-context'
import { GroupNameDialog } from './GroupDialogs'
import { DashboardIconDialog, IconPickerDialog } from './IconPickerDialog'
import {
  addGroup,
  moveItem,
  removeGroup,
  renameGroup,
  setGroupIcon,
} from './layout'
import { ItemName, RailTip, sidebarItemClass } from './SidebarItem'
import {
  DashboardItem,
  type Dnd,
  GroupSection,
  RailGroup,
} from './SidebarNodes'

export const COLLAPSED_STORAGE_KEY = 'ninbi-sidebar-collapsed'

function readCollapsed(): string[] {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(COLLAPSED_STORAGE_KEY) ?? '[]',
    )
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : []
  } catch {
    return []
  }
}

function writeCollapsed(ids: string[]) {
  try {
    localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(ids))
  } catch {
    // sem armazenamento: o grupo só não lembra o estado
  }
}

/** Recolhido, nada se arrasta (MENU-20); o link também não, que por padrão é arrastável. */
const NO_DND: Dnd = {
  draggable: () => ({ draggable: false }),
  dropOn: () => ({}),
}

function ListError({ rail, onRetry }: { rail: boolean; onRetry: () => void }) {
  if (rail) {
    return (
      <RailTip rail label={MESSAGES.dashboardsLoadFailed}>
        <button
          type="button"
          onClick={onRetry}
          className={sidebarItemClass({ rail })}
        >
          <RotateCw className="text-destructive" aria-hidden="true" />
          <ItemName name="Tentar novamente" rail />
        </button>
      </RailTip>
    )
  }
  return (
    <div className="flex flex-col items-start gap-2 px-1">
      <p role="alert" className="text-destructive text-sm">
        {MESSAGES.dashboardsLoadFailed}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        Tentar novamente
      </Button>
    </div>
  )
}

function ListSkeleton({ rail }: { rail: boolean }) {
  const className = rail ? 'size-11 rounded-[6px]' : 'h-11 w-full rounded-[6px]'
  return (
    <>
      <Skeleton className={className} />
      <Skeleton className={className} />
      <Skeleton className={className} />
    </>
  )
}

function NodeIconDialog({
  node,
  onPickForGroup,
  onClose,
}: {
  node: SidebarDashboardNode | SidebarGroupNode
  onPickForGroup: (icon: SidebarIcon | null) => void
  onClose: () => void
}) {
  if (node.type === 'dashboard') {
    return <DashboardIconDialog dashboard={node} onClose={onClose} />
  }
  return (
    <IconPickerDialog
      name={node.name}
      current={node.icon}
      resetLabel={MESSAGES.iconUseFolder}
      onPick={onPickForGroup}
      onClose={onClose}
    />
  )
}

function SharedSection({
  items,
  rail,
  dnd,
  onChangeIcon,
}: {
  items: SidebarDashboardNode[]
  rail: boolean
  dnd: Dnd
  onChangeIcon: (node: SidebarDashboardNode) => void
}) {
  if (items.length === 0) return null
  return (
    <section
      aria-labelledby="sidebar-shared-title"
      className="mt-2 flex flex-col gap-1.5"
    >
      <h2
        id="sidebar-shared-title"
        className={
          rail
            ? 'sr-only'
            : 'px-3 py-1 font-medium text-muted-foreground text-xs'
        }
      >
        {MESSAGES.sharedWithMe}
      </h2>
      {items.map((item) => (
        <DashboardItem
          key={item.id}
          node={item}
          rail={rail}
          dnd={dnd}
          dropTarget={false}
          onChangeIcon={onChangeIcon}
        />
      ))}
    </section>
  )
}

/** Dashboards soltos e grupos do usuário, dentro da área que rola da sidebar. */
export function SidebarDashboards({ rail = false }: { rail?: boolean }) {
  const { user } = useMember()
  const sidebar = useSidebar()
  const save = useSaveSidebar()
  const saveIcon = useSaveSidebar(MESSAGES.iconSaveFailed)
  const [iconOf, setIconOf] = useState<
    SidebarDashboardNode | SidebarGroupNode | null
  >(null)
  const [collapsed, setCollapsed] = useState<string[]>(readCollapsed)
  const [newDashboardOpen, setNewDashboardOpen] = useState(false)
  const dragged = useRef<string | null>(null)
  const [groupDialog, setGroupDialog] = useState<
    { mode: 'new' } | { mode: 'rename'; group: SidebarGroupNode } | null
  >(null)
  const canCreate = !!user && can(user.role, 'dashboards.create')

  function toggle(groupId: string) {
    const next = collapsed.includes(groupId)
      ? collapsed.filter((id) => id !== groupId)
      : [...collapsed, groupId]
    setCollapsed(next)
    writeCollapsed(next)
  }

  const liveDnd: Dnd = {
    draggable: (id) => ({
      draggable: true,
      onDragStart: (event) => {
        event.stopPropagation()
        dragged.current = id
        event.dataTransfer?.setData('text/plain', id)
      },
    }),
    dropOn: (target) => ({
      onDragOver: (event) => event.preventDefault(),
      onDrop: (event) => {
        event.preventDefault()
        event.stopPropagation()
        const id = dragged.current
        dragged.current = null
        if (!id || !sidebar.data) return
        const next = moveItem(sidebar.data, id, target)
        if (next !== sidebar.data) save.mutate(next)
      },
    }),
  }

  const dnd = rail ? NO_DND : liveDnd

  return (
    <div className="flex min-h-full flex-col gap-1.5">
      {newDashboardOpen && (
        <NewDashboardDialog open onOpenChange={setNewDashboardOpen} />
      )}
      {iconOf && (
        <NodeIconDialog
          node={iconOf}
          onClose={() => setIconOf(null)}
          onPickForGroup={(icon) =>
            sidebar.data &&
            saveIcon.mutate(setGroupIcon(sidebar.data, iconOf.id, icon))
          }
        />
      )}
      {groupDialog && (
        <GroupNameDialog
          title={groupDialog.mode === 'new' ? 'Novo grupo' : 'Renomear grupo'}
          initialName={
            groupDialog.mode === 'rename' ? groupDialog.group.name : ''
          }
          onClose={() => setGroupDialog(null)}
          onSubmit={(name) => {
            if (!sidebar.data) return
            save.mutate(
              groupDialog.mode === 'new'
                ? addGroup(sidebar.data, crypto.randomUUID(), name)
                : renameGroup(sidebar.data, groupDialog.group.id, name),
            )
          }}
        />
      )}
      <div className="flex flex-col gap-1.5 pb-2">
        {canCreate && (
          <RailTip rail={rail} label="Novo dashboard">
            <button
              type="button"
              className={sidebarItemClass({ rail })}
              onClick={() => setNewDashboardOpen(true)}
            >
              <Plus aria-hidden="true" />
              <ItemName name="Novo dashboard" rail={rail} />
            </button>
          </RailTip>
        )}
        {!rail && (
          <button
            type="button"
            className={sidebarItemClass({})}
            onClick={() => setGroupDialog({ mode: 'new' })}
          >
            <FolderPlus aria-hidden="true" />
            <ItemName name="Novo grupo" rail={false} />
          </button>
        )}
      </div>
      {sidebar.isError ? (
        <ListError rail={rail} onRetry={() => void sidebar.refetch()} />
      ) : !sidebar.data ? (
        <ListSkeleton rail={rail} />
      ) : (
        <>
          {sidebar.data.items.map((item) => {
            if (item.type === 'dashboard') {
              return (
                <DashboardItem
                  key={item.id}
                  node={item}
                  rail={rail}
                  dnd={dnd}
                  onChangeIcon={setIconOf}
                />
              )
            }
            if (rail) return <RailGroup key={item.id} group={item} />
            return (
              <GroupSection
                key={item.id}
                group={item}
                collapsed={collapsed.includes(item.id)}
                onToggle={() => toggle(item.id)}
                onRename={() => setGroupDialog({ mode: 'rename', group: item })}
                onRemove={() =>
                  sidebar.data &&
                  save.mutate(removeGroup(sidebar.data, item.id))
                }
                onChangeIcon={() => setIconOf(item)}
                onChangeDashboardIcon={setIconOf}
                dnd={dnd}
              />
            )
          })}
          <SharedSection
            items={sidebar.data.shared}
            rail={rail}
            dnd={dnd}
            onChangeIcon={setIconOf}
          />
          <div
            data-testid="sidebar-end"
            className="min-h-8 flex-1"
            {...dnd.dropOn({ rootEnd: true })}
          />
        </>
      )}
    </div>
  )
}

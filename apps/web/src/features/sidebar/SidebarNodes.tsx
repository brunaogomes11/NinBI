import {
  MESSAGES,
  type SidebarDashboardNode,
  type SidebarGroupNode,
} from '@ninbi/contracts'
import { ChevronDown, ChevronRight, MoreHorizontal } from 'lucide-react'
import type { DragEvent } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useOrganizationPath } from '@/features/organizations/organization-context'
import type { DropTarget } from './layout'
import { ItemName, NodeIcon, RailTip, sidebarItemClass } from './SidebarItem'

/** Arrastar nativo: `draggable` e `dropOn` ligam um elemento ao arraste da lista. */
export interface Dnd {
  draggable: (id: string) => {
    draggable: boolean
    onDragStart?: (event: DragEvent) => void
  }
  dropOn: (target: DropTarget) => {
    onDragOver?: (event: DragEvent) => void
    onDrop?: (event: DragEvent) => void
  }
}

interface NodeAction {
  label: string
  onSelect: () => void
}

/** O botão "…" ao lado do item. */
function ItemActions({
  name,
  actions,
}: {
  name: string
  actions: NodeAction[]
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={MESSAGES.itemActions(name)}
          className="shrink-0"
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map((action) => (
          <DropdownMenuItem key={action.label} onSelect={action.onSelect}>
            {action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function useDashboardPath(): (id: string) => string {
  const pathTo = useOrganizationPath()
  return (id) => pathTo(`/dashboards/${id}`)
}

export function DashboardItem({
  node,
  rail,
  dnd,
  dropTarget = true,
  onChangeIcon,
}: {
  node: SidebarDashboardNode
  rail: boolean
  dnd: Dnd
  dropTarget?: boolean
  onChangeIcon: (node: SidebarDashboardNode) => void
}) {
  const { pathname } = useLocation()
  const dashboardPath = useDashboardPath()
  const link = (
    <NavLink
      to={dashboardPath(node.id)}
      // Texto pronto, e não função: a dica junta as próprias props às do link.
      className={`${sidebarItemClass({
        isActive: pathname === dashboardPath(node.id),
        rail,
      })} ${rail ? '' : 'flex-1'}`}
      {...dnd.draggable(node.id)}
      {...(dropTarget ? dnd.dropOn({ before: node.id }) : {})}
    >
      <NodeIcon node={node} />
      <ItemName name={node.name} rail={rail} />
    </NavLink>
  )
  if (rail)
    return (
      <RailTip rail label={node.name}>
        {link}
      </RailTip>
    )
  return (
    <div className="flex items-center gap-1">
      {link}
      {node.canChangeIcon && (
        <ItemActions
          name={node.name}
          actions={[
            { label: MESSAGES.iconChange, onSelect: () => onChangeIcon(node) },
          ]}
        />
      )}
    </div>
  )
}

export function GroupSection({
  group,
  collapsed,
  onToggle,
  onRename,
  onRemove,
  onChangeIcon,
  onChangeDashboardIcon,
  dnd,
}: {
  group: SidebarGroupNode
  collapsed: boolean
  onToggle: () => void
  onRename: () => void
  onRemove: () => void
  onChangeIcon: () => void
  onChangeDashboardIcon: (node: SidebarDashboardNode) => void
  dnd: Dnd
}) {
  const Chevron = collapsed ? ChevronRight : ChevronDown
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={onToggle}
          {...dnd.draggable(group.id)}
          {...dnd.dropOn({ intoGroup: group.id })}
          className={`${sidebarItemClass({})} flex-1`}
        >
          <NodeIcon node={group} />
          <ItemName name={group.name} rail={false} />
          <Chevron aria-hidden="true" />
        </button>
        <ItemActions
          name={group.name}
          actions={[
            { label: 'Renomear grupo', onSelect: onRename },
            { label: MESSAGES.iconChange, onSelect: onChangeIcon },
            { label: 'Excluir grupo', onSelect: onRemove },
          ]}
        />
      </div>
      {!collapsed && (
        <div className="flex flex-col gap-1.5 pl-3">
          {group.items.length === 0 ? (
            <p className="px-3 py-1 text-muted-foreground text-sm">
              {MESSAGES.groupEmpty}
            </p>
          ) : (
            group.items.map((item) => (
              <DashboardItem
                key={item.id}
                node={item}
                rail={false}
                dnd={dnd}
                onChangeIcon={onChangeDashboardIcon}
              />
            ))
          )}
        </div>
      )}
    </div>
  )
}

/** O grupo no menu recolhido: o botão abre ao lado a lista dos dashboards dele (MENU-18, MENU-19). */
export function RailGroup({ group }: { group: SidebarGroupNode }) {
  const { pathname } = useLocation()
  const dashboardPath = useDashboardPath()
  const isActive = group.items.some(
    (item) => dashboardPath(item.id) === pathname,
  )
  return (
    <DropdownMenu>
      <RailTip rail label={group.name}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-active={isActive}
            className={sidebarItemClass({ isActive, rail: true })}
          >
            <NodeIcon node={group} />
            <ItemName name={group.name} rail />
          </button>
        </DropdownMenuTrigger>
      </RailTip>
      <DropdownMenuContent side="right" align="start" className="w-60">
        <DropdownMenuLabel className="truncate">{group.name}</DropdownMenuLabel>
        {group.items.length === 0 && (
          <p className="px-2 py-1.5 text-muted-foreground text-sm">
            {MESSAGES.groupEmpty}
          </p>
        )}
        {group.items.map((item) => (
          <DropdownMenuItem key={item.id} asChild>
            <Link to={dashboardPath(item.id)}>
              <NodeIcon node={item} />
              <ItemName name={item.name} rail={false} />
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

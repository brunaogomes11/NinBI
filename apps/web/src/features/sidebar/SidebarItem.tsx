import type { SidebarDashboardNode, SidebarGroupNode } from '@ninbi/contracts'
import { Folder } from 'lucide-react'
import type { ReactElement, ReactNode } from 'react'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { initialsOf } from '@/lib/initials'
import { cn } from '@/lib/utils'
import { SIDEBAR_ICON_COMPONENTS } from './icons'

/** Botão retangular do menu; recolhido, vira um quadrado de 44 px só com o ícone (MENU-01, MENU-14). */
export function sidebarItemClass({
  isActive = false,
  rail = false,
}: {
  isActive?: boolean
  rail?: boolean
}) {
  return cn(
    'flex h-11 min-w-0 shrink-0 items-center rounded-[6px] border text-left font-medium text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&_svg]:size-5 [&_svg]:shrink-0',
    rail ? 'w-11 justify-center' : 'gap-3 px-3',
    isActive
      ? 'border-transparent bg-[image:var(--gradient-brand)] text-primary-foreground'
      : 'border-border bg-card text-muted-foreground hover:bg-card-elevated hover:text-foreground',
  )
}

/** Nome do item; recolhido, só para leitor de tela. */
export function ItemName({ name, rail }: { name: string; rail: boolean }) {
  return (
    <span
      title={rail ? undefined : name}
      className={rail ? 'sr-only' : 'min-w-0 flex-1 truncate'}
    >
      {name}
    </span>
  )
}

/** Com o menu recolhido, mostra `label` ao lado do item no cursor ou no foco (MENU-17). */
export function RailTip({
  rail,
  label,
  children,
}: {
  rail: boolean
  label: ReactNode
  children: ReactElement
}) {
  if (!rail) return children
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}

/** O ícone escolhido ou, sem ele, as iniciais do dashboard ou a pasta do grupo (MENU-08). */
export function NodeIcon({
  node,
}: {
  node: SidebarDashboardNode | SidebarGroupNode
}) {
  if (node.icon) {
    const Icon = SIDEBAR_ICON_COMPONENTS[node.icon]
    return <Icon data-icon={node.icon} aria-hidden="true" />
  }
  if (node.type === 'group') return <Folder aria-hidden="true" />
  return (
    // As iniciais vêm do CSS para não entrarem no texto do item, que já é o nome.
    <span
      aria-hidden="true"
      data-initials={initialsOf(node.name)}
      className="grid size-5 shrink-0 place-items-center rounded-[4px] bg-current/15 font-bold text-[10px] before:content-[attr(data-initials)]"
    />
  )
}

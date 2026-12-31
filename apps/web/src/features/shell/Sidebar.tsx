import { MESSAGES } from '@ninbi/contracts'
import {
  House,
  type LucideIcon,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from 'lucide-react'
import { useState } from 'react'
import { NavLink, useLocation, useMatch } from 'react-router'
import { TooltipProvider } from '@/components/ui/tooltip'
import { OrganizationSwitcher } from '@/features/organizations/OrganizationSwitcher'
import {
  useMember,
  useOrganizationPath,
} from '@/features/organizations/organization-context'
import { visibleSettingsTabs } from '@/features/settings/settingsTabs'
import { SidebarDashboards } from '@/features/sidebar/SidebarDashboards'
import {
  ItemName,
  RailTip,
  sidebarItemClass,
} from '@/features/sidebar/SidebarItem'
import { cn } from '@/lib/utils'
import { BrandMark } from './BrandMark'
import { ThemeToggle } from './ThemeToggle'
import { useSidebarRail } from './useSidebarRail'

function PageLink({
  to,
  end = false,
  icon: Icon,
  name,
  rail,
}: {
  to: string
  end?: boolean
  icon: LucideIcon
  name: string
  rail: boolean
}) {
  const isActive = useMatch({ path: to, end }) !== null
  return (
    <RailTip rail={rail} label={name}>
      <NavLink
        to={to}
        end={end}
        className={sidebarItemClass({ isActive, rail })}
      >
        <Icon aria-hidden="true" />
        <ItemName name={name} rail={rail} />
      </NavLink>
    </RailTip>
  )
}

function RailToggle({
  rail,
  onToggle,
}: {
  rail: boolean
  onToggle: () => void
}) {
  const label = rail ? MESSAGES.menuExpand : MESSAGES.menuCollapse
  const Icon = rail ? PanelLeftOpen : PanelLeftClose
  return (
    <RailTip rail={rail} label={label}>
      <button
        type="button"
        aria-label={label}
        title={rail ? undefined : label}
        onClick={onToggle}
        className="grid size-11 shrink-0 place-items-center rounded-[6px] text-muted-foreground outline-none hover:bg-card-elevated hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon className="size-5" aria-hidden="true" />
      </button>
    </RailTip>
  )
}

export function Sidebar() {
  const { key } = useLocation()
  const [expandedOn, setExpandedOn] = useState<string | null>(null)
  const expanded = expandedOn === key
  const { user } = useMember()
  const pathTo = useOrganizationPath()
  const showSettings = !!user && visibleSettingsTabs(user.role).length > 0
  const { rail, canToggle, toggle } = useSidebarRail()

  return (
    <TooltipProvider disableHoverableContent>
      <nav
        aria-label="Barra lateral"
        data-expanded={expanded}
        data-rail={rail}
        className={cn(
          'ocean-nav flex shrink-0 flex-col gap-4 border-border border-r bg-sidebar p-4',
          rail ? 'w-[72px]' : 'w-64',
        )}
      >
        <div
          className={cn(
            'flex items-center',
            rail ? 'flex-col gap-3' : 'justify-between',
          )}
        >
          <BrandMark symbolOnly={rail} className={rail ? '' : 'px-2 pt-1'} />
          {canToggle && <RailToggle rail={rail} onToggle={toggle} />}
          <button
            type="button"
            className="mobile-menu rounded-control p-2"
            aria-label="Menu de navegação"
            aria-expanded={expanded}
            onClick={() => setExpandedOn(expanded ? null : key)}
          >
            <Menu aria-hidden="true" />
          </button>
        </div>
        <OrganizationSwitcher rail={rail} />
        <PageLink
          to={pathTo('/')}
          end
          icon={House}
          name="Visão geral"
          rail={rail}
        />
        <ThemeToggle rail={rail} />
        <div
          className={cn(
            'flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto',
            rail && '[scrollbar-width:none]',
          )}
        >
          <SidebarDashboards rail={rail} />
        </div>
        {showSettings && (
          <PageLink
            to={pathTo('/configuracoes')}
            icon={Settings}
            name="Configurações"
            rail={rail}
          />
        )}
      </nav>
    </TooltipProvider>
  )
}

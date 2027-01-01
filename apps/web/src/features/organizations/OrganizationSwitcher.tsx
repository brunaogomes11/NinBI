import { ROLE_LABELS } from '@ninbi/contracts'
import { Check, ChevronsUpDown, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useSession } from '@/features/auth/useSession'
import { RailTip } from '@/features/sidebar/SidebarItem'
import { initialsOf } from '@/lib/initials'
import { cn } from '@/lib/utils'
import { NewOrganizationDialog } from './NewOrganizationDialog'
import { organizationHome, useOrganization } from './organization-context'

function Initials({ name }: { name: string }) {
  return (
    // As iniciais vêm do CSS para não entrarem no texto do botão, que já é o nome.
    <span
      aria-hidden="true"
      data-initials={initialsOf(name)}
      className="grid size-7 shrink-0 place-items-center rounded-[5px] bg-accent-text/15 font-bold text-accent-text text-xs before:content-[attr(data-initials)]"
    />
  )
}

/** Seletor de organização do menu: a atual, as outras e "Nova organização" (TROCA-01). */
export function OrganizationSwitcher({ rail }: { rail: boolean }) {
  const { user } = useSession()
  const current = useOrganization()
  const [creating, setCreating] = useState(false)
  if (!user || !current) return null

  return (
    <>
      <DropdownMenu>
        <RailTip rail={rail} label={current.name}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={`Organização ${current.name}, ${ROLE_LABELS[current.role]}`}
              className={cn(
                'flex shrink-0 items-center rounded-[6px] border border-border bg-card text-left outline-none transition-colors hover:bg-card-elevated focus-visible:ring-2 focus-visible:ring-ring',
                rail
                  ? 'size-11 justify-center'
                  : 'min-h-13 gap-2.5 px-2.5 py-2',
              )}
            >
              <Initials name={current.name} />
              {!rail && (
                <>
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span
                      title={current.name}
                      className="truncate font-semibold text-foreground text-sm"
                    >
                      {current.name}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {ROLE_LABELS[current.role]}
                    </span>
                  </span>
                  <ChevronsUpDown
                    className="size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </>
              )}
            </button>
          </DropdownMenuTrigger>
        </RailTip>
        <DropdownMenuContent
          side={rail ? 'right' : 'bottom'}
          align="start"
          className="w-64"
        >
          {user.organizations.map((item) => {
            const isCurrent = item.id === current.id
            return (
              <DropdownMenuItem key={item.id} asChild>
                <Link
                  to={organizationHome(user, item.slug)}
                  aria-current={isCurrent ? 'true' : undefined}
                >
                  <Initials name={item.name} />
                  <span title={item.name} className="min-w-0 flex-1 truncate">
                    {item.name}
                  </span>
                  {isCurrent && <Check aria-hidden="true" />}
                </Link>
              </DropdownMenuItem>
            )
          })}
          {user.canCreateOrganizations && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setCreating(true)}>
                <Plus aria-hidden="true" />
                Nova organização
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {creating && <NewOrganizationDialog onClose={() => setCreating(false)} />}
    </>
  )
}

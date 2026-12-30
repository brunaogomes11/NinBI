import {
  type DashboardDto,
  MESSAGES,
  SIDEBAR_ICON_LABELS,
  SIDEBAR_ICONS,
  type SidebarIcon,
} from '@ninbi/contracts'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useSetDashboardIcon } from '@/features/dashboards/api'
import { SIDEBAR_ICON_COMPONENTS } from './icons'

function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}

/** Ícones cujo nome contém o texto, sem diferenciar maiúsculas nem acentos (MENU-06). */
export function searchIcons(query: string): SidebarIcon[] {
  const wanted = plain(query)
  return SIDEBAR_ICONS.filter((icon) =>
    plain(SIDEBAR_ICON_LABELS[icon]).includes(wanted),
  )
}

/** "Ícone de “nome”": busca, grade de ícones e a volta ao padrão (MENU-04 a MENU-07). */
export function IconPickerDialog({
  name,
  current,
  resetLabel,
  onPick,
  onClose,
}: {
  name: string
  current: SidebarIcon | null
  resetLabel: string
  onPick: (icon: SidebarIcon | null) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState('')
  const icons = searchIcons(query)

  function pick(icon: SidebarIcon | null) {
    if (icon !== current) onPick(icon)
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{MESSAGES.iconTitle(name)}</DialogTitle>
        </DialogHeader>
        <Input
          type="search"
          autoComplete="off"
          aria-label={MESSAGES.iconSearch}
          placeholder={MESSAGES.iconSearch}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="max-h-72 min-h-24 overflow-y-auto">
          {icons.length === 0 ? (
            <p role="status" className="py-8 text-center text-muted-foreground">
              {MESSAGES.iconNone}
            </p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-2 p-1">
              {icons.map((icon) => {
                const Icon = SIDEBAR_ICON_COMPONENTS[icon]
                return (
                  <button
                    key={icon}
                    type="button"
                    aria-label={SIDEBAR_ICON_LABELS[icon]}
                    title={SIDEBAR_ICON_LABELS[icon]}
                    aria-pressed={icon === current}
                    onClick={() => pick(icon)}
                    className="grid h-11 place-items-center rounded-[6px] border text-muted-foreground outline-none hover:bg-card-elevated hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-transparent aria-pressed:bg-[image:var(--gradient-brand)] aria-pressed:text-primary-foreground"
                  >
                    <Icon className="size-5" aria-hidden="true" />
                  </button>
                )
              })}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => pick(null)}>
            {resetLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** A troca do ícone de um dashboard, igual no menu e na página dele. */
export function DashboardIconDialog({
  dashboard,
  onClose,
}: {
  dashboard: Pick<DashboardDto, 'id' | 'name' | 'icon'>
  onClose: () => void
}) {
  const setIcon = useSetDashboardIcon()
  return (
    <IconPickerDialog
      name={dashboard.name}
      current={dashboard.icon}
      resetLabel={MESSAGES.iconUseInitials}
      onClose={onClose}
      onPick={(icon) =>
        setIcon.mutate({
          dashboardId: dashboard.id,
          icon,
          previous: dashboard.icon,
        })
      }
    />
  )
}

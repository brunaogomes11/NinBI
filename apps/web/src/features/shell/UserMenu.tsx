import { ROLE_LABELS } from '@ninbi/contracts'
import { Building2, ChevronDown, KeyRound, LogOut } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ChangePasswordDialog } from '@/features/auth/ChangePasswordDialog'
import { useLogout } from '@/features/auth/useLogout'
import {
  platformHome,
  useMember,
} from '@/features/organizations/organization-context'
import { initialsOf } from '@/lib/initials'

export function UserMenu() {
  const { user } = useMember()
  const [passwordOpen, setPasswordOpen] = useState(false)
  const logout = useLogout()

  if (!user) return null

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex items-center gap-3 rounded-control px-2 py-1.5 text-left outline-none transition-colors hover:bg-card-elevated focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Avatar>
              <AvatarFallback className="bg-[image:var(--gradient-brand)] font-semibold text-primary-foreground">
                {initialsOf(user.name)}
              </AvatarFallback>
            </Avatar>
            <span className="flex flex-col leading-tight">
              <span className="font-semibold text-foreground text-sm">
                {user.name}
              </span>
              <span className="text-muted-foreground text-xs">
                {ROLE_LABELS[user.role]}
              </span>
            </span>
            <ChevronDown
              className="size-4 text-muted-foreground"
              aria-hidden="true"
            />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-48">
          <DropdownMenuItem onSelect={() => setPasswordOpen(true)}>
            <KeyRound aria-hidden="true" />
            Alterar senha
          </DropdownMenuItem>
          {user.platformAdmin && (
            <DropdownMenuItem asChild>
              <Link to={platformHome(user)}>
                <Building2 aria-hidden="true" />
                Plataforma
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => logout.mutate()}>
            <LogOut aria-hidden="true" />
            Sair
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ChangePasswordDialog
        open={passwordOpen}
        onOpenChange={setPasswordOpen}
      />
    </>
  )
}

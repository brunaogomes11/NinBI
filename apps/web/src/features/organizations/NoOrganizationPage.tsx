import { MESSAGES } from '@ninbi/contracts'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useLogout } from '@/features/auth/useLogout'
import { useSession } from '@/features/auth/useSession'
import { BrandMark } from '@/features/shell/BrandMark'
import { NewOrganizationDialog } from './NewOrganizationDialog'

/** Quem não é membro ativo de nenhuma organização para aqui (TROCA-06). */
export function NoOrganizationPage() {
  const [creating, setCreating] = useState(false)
  const logout = useLogout()
  const canCreate = useSession().user?.canCreateOrganizations === true
  return (
    <main className="ocean-auth">
      <Card className="w-full max-w-md">
        <CardHeader className="items-center gap-4">
          <BrandMark />
          <CardTitle className="text-center text-xl">
            <h1>{MESSAGES.noOrganizationTitle}</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p className="mb-2 text-center text-muted-foreground">
            {canCreate
              ? MESSAGES.noOrganizationHint
              : MESSAGES.noOrganizationInviteHint}
          </p>
          {canCreate && (
            <Button
              type="button"
              onClick={() => setCreating(true)}
              className="bg-[image:var(--gradient-brand)] text-primary-foreground"
            >
              Nova organização
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
          >
            Sair
          </Button>
          {creating && (
            <NewOrganizationDialog onClose={() => setCreating(false)} />
          )}
        </CardContent>
      </Card>
    </main>
  )
}

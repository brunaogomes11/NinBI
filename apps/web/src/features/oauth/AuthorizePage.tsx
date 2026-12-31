import { MESSAGES, ROLE_LABELS, type Role } from '@ninbi/contracts'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useSession } from '@/features/auth/useSession'
import { BrandMark } from '@/features/shell/BrandMark'
import {
  authorizeParamsFrom,
  useAuthorizeDecision,
  useAuthorizeInfo,
} from './api'
import { leaveApp } from './leave-app'

/** O que o aplicativo poderá fazer, pelo papel de quem autoriza (MCPS-12, MCPS-13). */
export const ROLE_CAPABILITIES: Record<Role, string[]> = {
  ADMIN: [
    'Ver as conexões e o schema dos bancos',
    'Testar e criar conexões de banco',
    'Ver, criar e alterar dashboards',
  ],
  EDITOR: [
    'Ver as conexões e o schema dos bancos',
    'Ver e criar dashboards e alterar os que você pode editar',
  ],
  VIEWER: ['Ver os dashboards a que você tem acesso'],
}

/** `/oauth/autorizar`: o usuário logado confirma o acesso de um cliente MCP (MCPS-03, MCPS-05). */
export function AuthorizePage() {
  const [search] = useSearchParams()
  const params = authorizeParamsFrom(search)
  const info = useAuthorizeInfo(params)
  const decision = useAuthorizeDecision()

  const { user } = useSession()
  const organizations = user?.organizations ?? []
  // Com uma só, ela já vem escolhida; com várias, a pessoa precisa dizer qual (TROCA-07).
  const [chosenId, setChosenId] = useState(
    organizations.length === 1 ? organizations[0].id : '',
  )
  const chosen = organizations.find((item) => item.id === chosenId)

  const decide = (choice: 'allow' | 'deny') =>
    decision.mutate(
      {
        ...params,
        decision: choice,
        ...(choice === 'allow' && chosen ? { organizationId: chosen.id } : {}),
      },
      { onSuccess: (result) => leaveApp(result.redirectUrl) },
    )

  return (
    <main className="ocean-auth">
      <Card className="w-full max-w-md">
        <CardHeader className="items-center gap-4">
          <BrandMark />
          <CardTitle className="text-xl">
            <h1>Autorizar aplicativo</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {info.isPending && (
            <p className="text-muted-foreground">Carregando…</p>
          )}
          {info.isError && (
            <p role="alert" className="text-destructive">
              {info.error.message || MESSAGES.oauthAuthorizeLoadFailed}
            </p>
          )}
          {info.isSuccess && (
            <>
              <p>
                <strong>{info.data.clientName}</strong> quer acessar o NinBI
                como <strong>{info.data.userName}</strong>.
              </p>
              {organizations.length === 0 ? (
                <p role="alert">{MESSAGES.noOrganizationTitle}</p>
              ) : (
                <div className="grid gap-2">
                  <Label htmlFor="organizacao">Organização</Label>
                  <Select value={chosenId} onValueChange={setChosenId}>
                    <SelectTrigger id="organizacao" className="w-full">
                      <SelectValue placeholder="Escolha a organização" />
                    </SelectTrigger>
                    <SelectContent>
                      {organizations.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          {item.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-muted-foreground text-sm">
                    O aplicativo só acessa a organização escolhida.
                  </p>
                </div>
              )}
              {chosen && (
                <div className="grid gap-1">
                  <p className="text-sm">
                    Com seu papel nela ({ROLE_LABELS[chosen.role]}), ele poderá:
                  </p>
                  <ul className="list-disc pl-5 text-sm">
                    {ROLE_CAPABILITIES[chosen.role].map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="text-muted-foreground text-sm">
                Depois de autorizar, você volta para {info.data.redirectOrigin}.
                Você pode revogar o acesso nas Configurações da organização, aba
                Aplicativos.
              </p>
              {decision.error && (
                <p role="alert" className="text-destructive text-sm">
                  {decision.error.message}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={decision.isPending}
                  onClick={() => decide('deny')}
                >
                  Recusar
                </Button>
                <Button
                  type="button"
                  disabled={decision.isPending || !chosen}
                  onClick={() => decide('allow')}
                  className="bg-[image:var(--gradient-brand)] text-primary-foreground"
                >
                  Autorizar
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  )
}

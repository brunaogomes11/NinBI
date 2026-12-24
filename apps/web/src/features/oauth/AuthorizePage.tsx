import { MESSAGES, type Role } from '@ninbi/contracts'
import { useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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

const ROLE_LABEL: Record<Role, string> = {
  ADMIN: 'Administrador',
  EDITOR: 'Editor',
  VIEWER: 'Visualizador',
}

/** `/oauth/autorizar`: o usuário logado confirma o acesso de um cliente MCP (MCPS-03, MCPS-05). */
export function AuthorizePage() {
  const [search] = useSearchParams()
  const params = authorizeParamsFrom(search)
  const info = useAuthorizeInfo(params)
  const decision = useAuthorizeDecision()

  const decide = (choice: 'allow' | 'deny') =>
    decision.mutate(
      { ...params, decision: choice },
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
                como <strong>{info.data.userName}</strong> (
                {ROLE_LABEL[info.data.role]}).
              </p>
              <div className="grid gap-1">
                <p className="text-sm">Com sua permissão, ele poderá:</p>
                <ul className="list-disc pl-5 text-sm">
                  {ROLE_CAPABILITIES[info.data.role].map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <p className="text-muted-foreground text-sm">
                Depois de autorizar, você volta para {info.data.redirectOrigin}.
                Você pode revogar o acesso em Configurações, aba Aplicativos.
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
                  disabled={decision.isPending}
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

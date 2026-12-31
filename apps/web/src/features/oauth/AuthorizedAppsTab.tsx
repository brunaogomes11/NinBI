import { type AuthorizedAppDto, can, MESSAGES } from '@ninbi/contracts'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useMember } from '@/features/organizations/organization-context'
import { formatDateTime } from '@/lib/format'
import { useAuthorizedApps, useMcpInfo, useRevokeApp } from './api'

/**
 * Copia pela API de área de transferência, que o navegador só oferece em HTTPS ou localhost.
 * Sem ela (NinBI por http na rede local), seleciona o campo para a pessoa copiar.
 */
function copyAddress(url: string, input: HTMLInputElement | null) {
  if (!navigator.clipboard) {
    input?.select()
    toast.info('Endereço selecionado: copie com Ctrl+C (ou Cmd+C)')
    return
  }
  navigator.clipboard
    .writeText(url)
    .then(() => toast.success('Endereço copiado'))
    .catch(() => toast.error('Não foi possível copiar o endereço'))
}

function McpAddress() {
  const info = useMcpInfo()
  const input = useRef<HTMLInputElement>(null)
  if (info.isPending) return <Skeleton className="h-9 w-full max-w-md" />
  if (info.isError || !info.data.enabled || !info.data.url) {
    return (
      <p role="status" className="text-muted-foreground text-sm">
        O servidor MCP está desligado. Peça ao administrador para definir a
        variável NINBI_PUBLIC_URL com o endereço público do NinBI.
      </p>
    )
  }
  const url = info.data.url
  return (
    <div className="grid gap-2">
      <Label htmlFor="mcp-url">Endereço do servidor MCP</Label>
      <div className="flex max-w-xl gap-2">
        <Input ref={input} id="mcp-url" readOnly value={url} />
        <Button
          type="button"
          variant="outline"
          onClick={() => copyAddress(url, input.current)}
        >
          Copiar
        </Button>
      </div>
      <p className="text-muted-foreground text-sm">
        No Claude Code: claude mcp add --transport http ninbi {url}
      </p>
    </div>
  )
}

function RevokeDialog({
  app,
  onClose,
}: {
  app: AuthorizedAppDto | null
  onClose: () => void
}) {
  const revoke = useRevokeApp()
  return (
    <AlertDialog
      open={app !== null}
      onOpenChange={(open) => {
        if (!open) {
          revoke.reset()
          onClose()
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Revogar {app?.clientName}?</AlertDialogTitle>
          <AlertDialogDescription>
            O aplicativo perde o acesso ao NinBI na próxima chamada. Para usá-lo
            de novo será preciso autorizar outra vez.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {revoke.error && (
          <p role="alert" className="text-destructive text-sm">
            {revoke.error.message}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={revoke.isPending}
            onClick={(event) => {
              event.preventDefault()
              if (app) revoke.mutate(app.id, { onSuccess: onClose })
            }}
          >
            Revogar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Aba "Aplicativos" de Configurações: endereço do MCP e os clientes autorizados (MCPS-08). */
export function AuthorizedAppsTab() {
  const { user } = useMember()
  const canSeeAll = !!user && can(user.role, 'users.manage')
  const [all, setAll] = useState(false)
  const apps = useAuthorizedApps(canSeeAll && all)
  const [revoking, setRevoking] = useState<AuthorizedAppDto | null>(null)
  const showUser = canSeeAll && all
  const columns = showUser ? 5 : 4

  return (
    <div className="flex flex-col gap-4">
      <Card className="rounded-card p-6">
        <McpAddress />
      </Card>
      {canSeeAll && (
        <div className="flex items-center gap-2">
          <Switch id="apps-all" checked={all} onCheckedChange={setAll} />
          <Label htmlFor="apps-all">Todos os usuários</Label>
        </div>
      )}
      {apps.isError ? (
        <Card className="items-start gap-3 rounded-card p-6">
          <p role="alert" className="text-destructive">
            {MESSAGES.authorizedAppsLoadFailed}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => apps.refetch()}
          >
            Tentar novamente
          </Button>
        </Card>
      ) : (
        <Card className="rounded-card py-2">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Aplicativo</TableHead>
                {showUser && <TableHead>Usuário</TableHead>}
                <TableHead>Autorizado em</TableHead>
                <TableHead>Último uso</TableHead>
                <TableHead>
                  <span className="sr-only">Ações</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody aria-busy={apps.isPending}>
              {apps.isPending ? (
                <TableRow>
                  {Array.from({ length: columns }, (_, cell) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: células de esqueleto são todas iguais
                    <TableCell key={cell}>
                      <Skeleton className="h-4 w-full max-w-40" />
                    </TableCell>
                  ))}
                </TableRow>
              ) : apps.data.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={columns}
                    className="text-muted-foreground"
                  >
                    Nenhum aplicativo autorizado. Adicione o endereço acima como
                    servidor MCP no seu cliente (Claude, Cursor) e autorize o
                    acesso quando o navegador abrir.
                  </TableCell>
                </TableRow>
              ) : (
                apps.data.map((app) => (
                  <TableRow key={app.id}>
                    <TableCell className="font-medium">
                      {app.clientName}
                    </TableCell>
                    {showUser && <TableCell>{app.userName}</TableCell>}
                    <TableCell>{formatDateTime(app.createdAt)}</TableCell>
                    <TableCell>
                      {app.lastUsedAt
                        ? formatDateTime(app.lastUsedAt)
                        : 'Nunca'}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Revogar ${app.clientName}`}
                        onClick={() => setRevoking(app)}
                      >
                        Revogar
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>
      )}
      <RevokeDialog app={revoking} onClose={() => setRevoking(null)} />
    </div>
  )
}

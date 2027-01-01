import { zodResolver } from '@hookform/resolvers/zod'
import {
  MESSAGES,
  type OrganizationDto,
  type OrganizationNameInput,
  organizationNameSchema,
} from '@ninbi/contracts'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  AccountForm,
  showFormError,
  TextField,
} from '@/features/auth/account-form'
import { useSession } from '@/features/auth/useSession'
import { apiFetch } from '@/lib/api'
import { useOrganization } from './organization-context'

/** Aba "Organização": nome e exclusão (CONF-01, CONF-02). */
export function OrganizationTab() {
  const organization = useOrganization()
  const [deleting, setDeleting] = useState(false)
  if (!organization) return null
  return (
    <div className="flex max-w-xl flex-col gap-6">
      <Card className="gap-4 rounded-card p-6">
        <div>
          <h2 className="font-semibold text-lg">Nome</h2>
          <p className="text-muted-foreground text-sm">
            O endereço não muda quando o nome muda.
          </p>
        </div>
        <RenameForm organization={organization} />
      </Card>
      <Card className="items-start gap-4 rounded-card p-6">
        <div>
          <h2 className="font-semibold text-lg">Excluir organização</h2>
          <p className="text-muted-foreground text-sm">
            O acesso é bloqueado na hora. Conexões, dashboards e conversas são
            apagados após 7 dias; até lá, um Admin pode cancelar.
          </p>
        </div>
        <Button
          type="button"
          variant="destructive"
          onClick={() => setDeleting(true)}
        >
          Excluir organização
        </Button>
      </Card>
      {deleting && (
        <DeleteOrganizationDialog
          organization={organization}
          onClose={() => setDeleting(false)}
        />
      )}
    </div>
  )
}

function RenameForm({ organization }: { organization: OrganizationDto }) {
  const { refetch } = useSession()
  const form = useForm<OrganizationNameInput>({
    resolver: zodResolver(organizationNameSchema),
    defaultValues: { name: organization.name },
  })
  const rename = useMutation({
    mutationFn: (body: OrganizationNameInput) =>
      apiFetch('/api/organization', { method: 'PATCH', body }),
    onSuccess: async () => {
      await refetch()
      toast.success(MESSAGES.organizationRenamed)
    },
    onError: (error) => showFormError(form, error),
  })
  return (
    <AccountForm
      form={form}
      pending={rename.isPending}
      submitLabel="Salvar"
      onSubmit={(values) => rename.mutate(values)}
    >
      <TextField name="name" label="Nome da organização" autoComplete="off" />
    </AccountForm>
  )
}

function DeleteOrganizationDialog({
  organization: { name },
  onClose,
}: {
  organization: OrganizationDto
  onClose: () => void
}) {
  const { refetch } = useSession()
  const [typed, setTyped] = useState('')
  const remove = useMutation({
    mutationFn: () =>
      apiFetch('/api/organization/deletion', {
        method: 'POST',
        body: { name: typed },
      }),
    // A sessão relida traz a organização fechada, e a página dela toma o lugar desta.
    onSuccess: () => refetch(),
  })
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Excluir {name}?</DialogTitle>
          <DialogDescription>
            Todos os membros perdem o acesso agora. Em 7 dias, tudo é apagado.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            remove.mutate()
          }}
        >
          <div className="grid gap-2">
            <Label htmlFor="confirm-organization">
              Digite o nome da organização para confirmar
            </Label>
            <Input
              id="confirm-organization"
              autoComplete="off"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
          {remove.error && (
            <p role="alert" className="text-destructive text-sm">
              {remove.error.message}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={typed.trim() !== name || remove.isPending}
            >
              Excluir organização
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

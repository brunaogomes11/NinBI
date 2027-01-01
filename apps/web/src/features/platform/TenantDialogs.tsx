import { zodResolver } from '@hookform/resolvers/zod'
import {
  type FirstAdminInput,
  firstAdminSchema,
  type NewTenantInput,
  newTenantSchema,
  organizationUrl,
  type PlatformOrganizationDto,
  slugOf,
} from '@ninbi/contracts'
import { type ReactNode, useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  AccountForm,
  showFormError,
  TextField,
} from '@/features/auth/account-form'
import { useSession } from '@/features/auth/useSession'
import { useCreateTenant, useInviteFirstAdmin } from './api'

function FormDialog({
  title,
  description,
  onClose,
  children,
}: {
  title: string
  description: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="text-left">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}

/** Monta um tenant: nome, endereço e quem será o primeiro Admin (PLAT-04). */
export function NewTenantDialog({ onClose }: { onClose: () => void }) {
  const { user } = useSession()
  const create = useCreateTenant()
  const form = useForm<NewTenantInput>({
    resolver: zodResolver(newTenantSchema),
    defaultValues: { name: '', slug: '', adminEmail: '' },
  })
  const [name, slug] = useWatch({
    control: form.control,
    name: ['name', 'slug'],
  })
  const [slugEdited, setSlugEdited] = useState(false)

  // O endereço acompanha o nome até o operador escrever o seu.
  useEffect(() => {
    if (!slugEdited) form.setValue('slug', name.trim() ? slugOf(name) : '')
  }, [form, name, slugEdited])

  return (
    <FormDialog
      title="Nova organização"
      description="Ela começa vazia. O primeiro Admin recebe um convite por e-mail, válido por 7 dias; você não entra nela."
      onClose={onClose}
    >
      <AccountForm
        form={form}
        pending={create.isPending}
        submitLabel="Criar e convidar"
        onSubmit={(values) =>
          create.mutate(values, {
            onSuccess: onClose,
            onError: (error) => showFormError(form, error),
          })
        }
      >
        <TextField name="name" label="Nome" autoComplete="off" />
        <div className="grid gap-1">
          <TextField
            name="slug"
            label="Endereço"
            autoComplete="off"
            onInput={() => setSlugEdited(true)}
          />
          <p className="break-all text-muted-foreground text-sm">
            {user?.siteUrl
              ? organizationUrl(user.siteUrl, slug || 'endereco')
              : `/o/${slug || 'endereco'}`}
            . Não muda depois.
          </p>
        </div>
        <TextField
          name="adminEmail"
          label="E-mail do primeiro Admin"
          type="email"
          autoComplete="off"
        />
      </AccountForm>
    </FormDialog>
  )
}

/** Novo convite para o primeiro Admin, que pode ser outra pessoa (PLAT-05). */
export function FirstAdminDialog({
  organization,
  email,
  onClose,
}: {
  organization: PlatformOrganizationDto
  email: string
  onClose: () => void
}) {
  const invite = useInviteFirstAdmin(organization.id)
  const form = useForm<FirstAdminInput>({
    resolver: zodResolver(firstAdminSchema),
    defaultValues: { email },
  })
  return (
    <FormDialog
      title={`Convidar o Admin de ${organization.name}`}
      description="O convite anterior deixa de valer."
      onClose={onClose}
    >
      <AccountForm
        form={form}
        pending={invite.isPending}
        submitLabel="Enviar convite"
        onSubmit={(values) =>
          invite.mutate(values, {
            onSuccess: onClose,
            onError: (error) => showFormError(form, error),
          })
        }
      >
        <TextField
          name="email"
          label="E-mail"
          type="email"
          autoComplete="off"
        />
      </AccountForm>
    </FormDialog>
  )
}

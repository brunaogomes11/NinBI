import { zodResolver } from '@hookform/resolvers/zod'
import {
  type NewOrganizationInput,
  newOrganizationSchema,
  type OrganizationDto,
  type SessionUserDto,
} from '@ninbi/contracts'
import { useMutation } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { SESSION_QUERY_KEY, useSession } from '@/features/auth/useSession'
import { ApiError, apiFetch } from '@/lib/api'
import { useAppQueryClient } from '@/lib/query-client'
import { organizationHome, useOpenHome } from './organization-context'

/** "Nova organização": pede o nome, cria e abre a página inicial dela (TROCA-05). */
export function NewOrganizationDialog({ onClose }: { onClose: () => void }) {
  const client = useAppQueryClient()
  const { user } = useSession()
  const openHome = useOpenHome()
  const form = useForm<NewOrganizationInput>({
    resolver: zodResolver(newOrganizationSchema),
    defaultValues: { name: '' },
  })
  const create = useMutation({
    mutationFn: (values: NewOrganizationInput) =>
      apiFetch<OrganizationDto>('/api/organizations', {
        method: 'POST',
        body: values,
      }),
    onSuccess: (organization) => {
      client.setQueryData<SessionUserDto | null>(
        SESSION_QUERY_KEY,
        (session) =>
          session && {
            ...session,
            organizations: [...session.organizations, organization],
          },
      )
      onClose()
      openHome(organizationHome(user, organization.slug))
    },
    onError: (error) => {
      const nameError = error instanceof ApiError && error.fieldErrors?.name
      if (nameError) form.setError('name', { message: nameError })
      else form.setError('root', { message: error.message })
    },
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nova organização</DialogTitle>
          <DialogDescription>
            Ela começa vazia, com você como Admin. Conexões, dashboards e
            membros não passam de uma organização para outra.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            noValidate
            onSubmit={form.handleSubmit((values) => create.mutate(values))}
            className="flex flex-col gap-4"
          >
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Nome</FormLabel>
                  <FormControl>
                    <Input {...field} autoComplete="off" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {form.formState.errors.root && (
              <p role="alert" className="text-destructive text-sm">
                {form.formState.errors.root.message}
              </p>
            )}
            <DialogFooter>
              <Button
                type="submit"
                disabled={create.isPending}
                className="bg-[image:var(--gradient-brand)] text-primary-foreground"
              >
                Criar
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

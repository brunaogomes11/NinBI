import { zodResolver } from '@hookform/resolvers/zod'
import {
  type NewInvitationInput,
  newInvitationSchema,
  ROLE_LABELS,
  ROLES,
  type SentInvitationDto,
} from '@ninbi/contracts'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  AccountForm,
  showFormError,
  TextField,
} from '@/features/auth/account-form'
import { ApiError, apiFetch } from '@/lib/api'
import { INVITATIONS_QUERY_KEY, toastInvitation } from './api'

const EMAIL_ERRORS = ['ALREADY_MEMBER', 'INVITATION_EXISTS']

/** "Convidar": e-mail e papel; a pessoa define o próprio nome e senha (MEMB-01, MEMB-06). */
export function InviteDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient()
  const form = useForm<NewInvitationInput>({
    resolver: zodResolver(newInvitationSchema),
    defaultValues: { email: '', role: 'VIEWER' },
  })
  const invite = useMutation({
    mutationFn: (body: NewInvitationInput) =>
      apiFetch<SentInvitationDto>('/api/invitations', { method: 'POST', body }),
    onSuccess: async (sent) => {
      await queryClient.invalidateQueries({ queryKey: INVITATIONS_QUERY_KEY })
      toastInvitation(sent)
      onClose()
    },
    onError: (error) => {
      if (error instanceof ApiError && EMAIL_ERRORS.includes(error.code)) {
        form.setError('email', { message: error.message })
        return
      }
      showFormError(form, error)
    },
  })

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Convidar</DialogTitle>
          <DialogDescription>
            A pessoa recebe um link por e-mail, válido por 7 dias.
          </DialogDescription>
        </DialogHeader>
        <AccountForm
          form={form}
          pending={invite.isPending}
          submitLabel="Enviar convite"
          onSubmit={(values) => invite.mutate(values)}
        >
          <TextField
            name="email"
            label="E-mail"
            type="email"
            autoComplete="off"
          />
          <FormField
            control={form.control}
            name="role"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Papel</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {ROLES.map((role) => (
                      <SelectItem key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </AccountForm>
      </DialogContent>
    </Dialog>
  )
}

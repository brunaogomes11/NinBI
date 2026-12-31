import { zodResolver } from '@hookform/resolvers/zod'
import {
  MESSAGES,
  type PasswordResetCompleteInput,
  type PasswordResetLinkDto,
  passwordResetCompleteSchema,
} from '@ninbi/contracts'
import { useMutation } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { apiFetch } from '@/lib/api'
import { useAppQueryClient } from '@/lib/query-client'
import { AuthLayout } from './AuthLayout'
import {
  AccountForm,
  LinkEmail,
  NewPasswordFields,
  showFormError,
} from './account-form'
import {
  InvalidLinkPage,
  isLinkInvalid,
  LinkFailurePage,
  useEmailLink,
  useLinkToken,
} from './EmailLink'
import { SESSION_QUERY_KEY } from './useSession'

/** O link de "Esqueci minha senha": define a nova senha e volta ao login (CONTA-07). */
export function ResetPasswordPage() {
  const token = useLinkToken()
  const link = useEmailLink<PasswordResetLinkDto>(
    '/api/auth/password-reset/link',
    token,
  )
  if (!token || isLinkInvalid(link.error)) return <InvalidResetLink />
  if (link.error) {
    return (
      <LinkFailurePage
        message={link.error.message}
        onRetry={() => link.refetch()}
      />
    )
  }
  if (!link.data) return null
  return <PasswordForm key={token} token={token} email={link.data.email} />
}

function InvalidResetLink() {
  return (
    <InvalidLinkPage>
      <Button asChild>
        <Link to="/esqueci-senha">Pedir outro link</Link>
      </Button>
    </InvalidLinkPage>
  )
}

function PasswordForm({ token, email }: { token: string; email: string }) {
  const client = useAppQueryClient()
  const navigate = useNavigate()
  const form = useForm<PasswordResetCompleteInput>({
    resolver: zodResolver(passwordResetCompleteSchema),
    defaultValues: { token, password: '', confirmPassword: '' },
  })
  const complete = useMutation({
    mutationFn: (body: PasswordResetCompleteInput) =>
      apiFetch('/api/auth/password-reset/complete', { method: 'POST', body }),
    onSuccess: async () => {
      // A sessão deste navegador pode ter sido encerrada agora: pergunta de novo.
      await client.resetQueries({ queryKey: SESSION_QUERY_KEY })
      toast.success(MESSAGES.passwordReset)
      navigate('/entrar', { replace: true })
    },
    onError: (error) => showFormError(form, error),
  })
  if (isLinkInvalid(complete.error)) return <InvalidResetLink />
  return (
    <AuthLayout title="Defina uma nova senha">
      <AccountForm
        form={form}
        pending={complete.isPending}
        submitLabel="Salvar nova senha"
        onSubmit={(values) => complete.mutate(values)}
      >
        <LinkEmail email={email} />
        <NewPasswordFields />
      </AccountForm>
    </AuthLayout>
  )
}

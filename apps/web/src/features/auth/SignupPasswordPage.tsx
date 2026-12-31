import { zodResolver } from '@hookform/resolvers/zod'
import {
  type SessionUserDto,
  type SignupCompleteInput,
  type SignupLinkDto,
  signupCompleteSchema,
} from '@ninbi/contracts'
import { useMutation } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { apiFetch } from '@/lib/api'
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
import { useEnterAccount } from './useEnterAccount'

/** O link do cadastro: define a senha, cria a conta e a organização e entra (CONTA-03). */
export function SignupPasswordPage() {
  const token = useLinkToken()
  const link = useEmailLink<SignupLinkDto>('/api/auth/signup/link', token)
  if (!token || isLinkInvalid(link.error)) return <InvalidSignupLink />
  if (link.error) {
    return (
      <LinkFailurePage
        message={link.error.message}
        onRetry={() => link.refetch()}
      />
    )
  }
  if (!link.data) return null
  return <PasswordForm key={token} token={token} link={link.data} />
}

function InvalidSignupLink() {
  return (
    <InvalidLinkPage>
      <Button asChild>
        <Link to="/cadastro">Pedir outro link</Link>
      </Button>
    </InvalidLinkPage>
  )
}

function PasswordForm({ token, link }: { token: string; link: SignupLinkDto }) {
  const enterAccount = useEnterAccount()
  const form = useForm<SignupCompleteInput>({
    resolver: zodResolver(signupCompleteSchema),
    defaultValues: { token, password: '', confirmPassword: '' },
  })
  const complete = useMutation({
    mutationFn: (body: SignupCompleteInput) =>
      apiFetch<SessionUserDto>('/api/auth/signup/complete', {
        method: 'POST',
        body,
        notifyUnauthorized: false,
      }),
    onSuccess: enterAccount,
    onError: (error) => showFormError(form, error),
  })
  if (isLinkInvalid(complete.error)) return <InvalidSignupLink />
  return (
    <AuthLayout title="Defina sua senha">
      <p className="text-muted-foreground">
        Falta só isso para criar a organização {link.organizationName}.
      </p>
      <AccountForm
        form={form}
        pending={complete.isPending}
        submitLabel="Criar conta e entrar"
        onSubmit={(values) => complete.mutate(values)}
      >
        <LinkEmail email={link.email} />
        <NewPasswordFields />
      </AccountForm>
    </AuthLayout>
  )
}

import { zodResolver } from '@hookform/resolvers/zod'
import {
  MESSAGES,
  type PasswordResetRequestInput,
  passwordResetRequestSchema,
} from '@ninbi/contracts'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { apiFetch } from '@/lib/api'
import { AuthLayout } from './AuthLayout'
import { AccountForm, showFormError, TextField } from './account-form'
import { BackToLogin, LinkSentPage } from './LinkRequest'

/** "Esqueci minha senha" (CONTA-07). */
export function ForgotPasswordPage() {
  const [sent, setSent] = useState<PasswordResetRequestInput | null>(null)
  const form = useForm<PasswordResetRequestInput>({
    resolver: zodResolver(passwordResetRequestSchema),
    defaultValues: { email: '' },
  })
  const request = useMutation({
    mutationFn: (body: PasswordResetRequestInput) =>
      apiFetch('/api/auth/password-reset', { method: 'POST', body }),
  })

  if (sent) {
    return (
      <LinkSentPage
        message={MESSAGES.passwordResetSent}
        request={request}
        values={sent}
      />
    )
  }
  return (
    <AuthLayout title="Esqueci minha senha">
      <p className="text-muted-foreground">
        Informe o e-mail da sua conta para receber um link e definir uma nova
        senha.
      </p>
      <AccountForm
        form={form}
        pending={request.isPending}
        submitLabel="Enviar link"
        onSubmit={(values) =>
          request.mutate(values, {
            onSuccess: () => setSent(values),
            onError: (error) => showFormError(form, error),
          })
        }
      >
        <TextField
          name="email"
          label="E-mail"
          type="email"
          autoComplete="email"
        />
      </AccountForm>
      <BackToLogin />
    </AuthLayout>
  )
}

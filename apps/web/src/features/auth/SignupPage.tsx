import { zodResolver } from '@hookform/resolvers/zod'
import { MESSAGES, type SignupInput, signupSchema } from '@ninbi/contracts'
import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { apiFetch } from '@/lib/api'
import { AuthLayout } from './AuthLayout'
import { AccountForm, showFormError, TextField } from './account-form'
import { LinkSentPage } from './LinkRequest'

/** "Criar conta": pede o link que confirma o e-mail (CONTA-01). */
export function SignupPage() {
  const [sent, setSent] = useState<SignupInput | null>(null)
  const form = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: { name: '', email: '', organizationName: '' },
  })
  const signup = useMutation({
    mutationFn: (body: SignupInput) =>
      apiFetch('/api/auth/signup', { method: 'POST', body }),
  })

  if (sent) {
    return (
      <LinkSentPage
        message={MESSAGES.signupSent}
        request={signup}
        values={sent}
      />
    )
  }
  return (
    <AuthLayout title="Criar conta">
      <AccountForm
        form={form}
        pending={signup.isPending}
        submitLabel="Criar conta"
        onSubmit={(values) =>
          signup.mutate(values, {
            onSuccess: () => setSent(values),
            onError: (error) => showFormError(form, error),
          })
        }
      >
        <TextField name="name" label="Nome" autoComplete="name" />
        <TextField
          name="email"
          label="E-mail"
          type="email"
          autoComplete="email"
        />
        <TextField
          name="organizationName"
          label="Nome da organização"
          autoComplete="organization"
          placeholder="Ex.: Loja Aurora"
        />
      </AccountForm>
      <p className="text-sm">
        Já tem conta?{' '}
        <Link to="/entrar" className="text-accent-text hover:underline">
          Entrar
        </Link>
      </p>
    </AuthLayout>
  )
}

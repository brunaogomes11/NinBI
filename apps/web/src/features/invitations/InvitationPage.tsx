import { zodResolver } from '@hookform/resolvers/zod'
import {
  type InvitationLinkDto,
  type InvitationSignupInput,
  invitationSignupSchema,
  MESSAGES,
  type OrganizationDto,
  ROLE_LABELS,
  type SessionUserDto,
} from '@ninbi/contracts'
import { useMutation } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { AuthLayout } from '@/features/auth/AuthLayout'
import {
  AccountForm,
  LinkEmail,
  NewPasswordFields,
  showFormError,
  TextField,
} from '@/features/auth/account-form'
import {
  InvalidLinkPage,
  isLinkInvalid,
  LinkFailurePage,
  useEmailLink,
  useLinkToken,
} from '@/features/auth/EmailLink'
import { returnTo } from '@/features/auth/redirect'
import { useEnterAccount } from '@/features/auth/useEnterAccount'
import { useLogout } from '@/features/auth/useLogout'
import { SESSION_QUERY_KEY, useSession } from '@/features/auth/useSession'
import { organizationHome } from '@/features/organizations/organization-context'
import { apiFetch } from '@/lib/api'
import { useAppQueryClient } from '@/lib/query-client'

/** O link do convite: cria a conta, aceita com a que já existe ou pede para entrar (MEMB-02). */
export function InvitationPage() {
  const token = useLinkToken()
  const session = useSession()
  const link = useEmailLink<InvitationLinkDto>('/api/invitations/link', token)
  if (!token || isLinkInvalid(link.error)) return <InvalidInvitation />
  const error = link.error ?? session.error
  if (error) {
    return (
      <LinkFailurePage
        message={error.message}
        onRetry={() => {
          link.refetch()
          session.refetch()
        }}
      />
    )
  }
  if (!link.data || session.isLoading) return null

  const invitation = link.data
  const { user } = session
  return (
    <AuthLayout title={`Convite para ${invitation.organizationName}`}>
      <p className="text-muted-foreground">
        {invitation.invitedBy
          ? `${invitation.invitedBy} convidou você como `
          : 'Você recebeu um convite para entrar como '}
        <strong>{ROLE_LABELS[invitation.role]}</strong>.
      </p>
      {user ? (
        <AcceptInvitation token={token} invitation={invitation} user={user} />
      ) : invitation.hasAccount ? (
        <LoginToAccept email={invitation.email} token={token} />
      ) : (
        <NewAccount key={token} token={token} email={invitation.email} />
      )}
    </AuthLayout>
  )
}

function InvalidInvitation() {
  return (
    <InvalidLinkPage>
      <p>Peça a quem convidou para enviar o convite de novo.</p>
      <Button asChild variant="outline">
        <Link to="/">Ir para o NinBI</Link>
      </Button>
    </InvalidLinkPage>
  )
}

function LoginToAccept({ email, token }: { email: string; token: string }) {
  return (
    <>
      <p>Você já tem conta com o e-mail {email}.</p>
      <Button asChild>
        <Link to="/entrar" state={returnTo(`/convite#${token}`)}>
          Entrar para aceitar
        </Link>
      </Button>
    </>
  )
}

function AcceptInvitation({
  token,
  invitation,
  user,
}: {
  token: string
  invitation: InvitationLinkDto
  user: SessionUserDto
}) {
  const client = useAppQueryClient()
  const navigate = useNavigate()
  // Sair volta a este convite, agora sem a conta errada.
  const logout = useLogout(() => {})
  const accept = useMutation({
    mutationFn: () =>
      apiFetch<OrganizationDto>('/api/invitations/accept', {
        method: 'POST',
        body: { token },
      }),
    onSuccess: async (organization) => {
      await client.refetchQueries({ queryKey: SESSION_QUERY_KEY })
      navigate(organizationHome(organization.slug), { replace: true })
    },
  })

  if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
    return (
      <>
        <p role="alert">
          {MESSAGES.invitationOtherEmail}. Você entrou como {user.email}, e ele
          foi enviado para {invitation.email}.
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={logout.isPending}
          onClick={() => logout.mutate()}
        >
          Sair
        </Button>
      </>
    )
  }
  return (
    <>
      {accept.error && (
        <p role="alert" className="text-destructive text-sm">
          {accept.error.message}
        </p>
      )}
      <Button
        type="button"
        disabled={accept.isPending}
        onClick={() => accept.mutate()}
        className="bg-[image:var(--gradient-brand)] text-primary-foreground"
      >
        Aceitar convite
      </Button>
    </>
  )
}

function NewAccount({ token, email }: { token: string; email: string }) {
  const enterAccount = useEnterAccount()
  const form = useForm<InvitationSignupInput>({
    resolver: zodResolver(invitationSignupSchema),
    defaultValues: { token, name: '', password: '', confirmPassword: '' },
  })
  const signup = useMutation({
    mutationFn: (body: InvitationSignupInput) =>
      apiFetch<SessionUserDto>('/api/invitations/signup', {
        method: 'POST',
        body,
        notifyUnauthorized: false,
      }),
    onSuccess: enterAccount,
    onError: (error) => showFormError(form, error),
  })
  return (
    <AccountForm
      form={form}
      pending={signup.isPending}
      submitLabel="Criar conta e entrar"
      onSubmit={(values) => signup.mutate(values)}
    >
      <LinkEmail email={email} />
      <TextField name="name" label="Nome" autoComplete="name" />
      <NewPasswordFields />
    </AccountForm>
  )
}

import { type InvitationDto, MESSAGES } from '@ninbi/contracts'
import { screen, waitFor, within } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import {
  makeUser,
  renderApp,
  sessionHandler,
  usersHandler,
} from '@/test/renderApp'
import { expiryLabel } from './InvitationsSection'

const DAY = 24 * 60 * 60 * 1000
const inDays = (days: number) =>
  new Date(Date.now() + days * DAY - 1000).toISOString()

function openMembers(
  options: {
    emailSent?: boolean
    refuse?: { code: string; message: string }
  } = {},
) {
  const { emailSent = true, refuse } = options
  const invitations: InvitationDto[] = [
    { id: 'i-1', email: 'eva@x.com', role: 'VIEWER', expiresAt: inDays(-1) },
  ]
  const bodies: unknown[] = []
  const view = renderApp('/configuracoes/membros', {
    handlers: [
      sessionHandler(makeUser()),
      usersHandler(),
      http.get('/api/invitations', () => HttpResponse.json(invitations)),
      http.get('/api/users/usage', () =>
        HttpResponse.json({ used: 1 + invitations.length, max: 25 }),
      ),
      http.post('/api/invitations', async ({ request }) => {
        const body = (await request.json()) as Pick<
          InvitationDto,
          'email' | 'role'
        >
        bodies.push(body)
        if (refuse) return HttpResponse.json(refuse, { status: 409 })
        const created = { id: 'i-2', ...body, expiresAt: inDays(7) }
        invitations.unshift(created)
        return HttpResponse.json({ ...created, emailSent }, { status: 201 })
      }),
      http.post('/api/invitations/:id/resend', () => {
        const [first] = invitations as [InvitationDto]
        first.expiresAt = inDays(7)
        return HttpResponse.json({ ...first, emailSent })
      }),
      http.delete('/api/invitations/:id', () => {
        invitations.pop()
        return new HttpResponse(null, { status: 204 })
      }),
    ],
  })
  return { ...view, bodies }
}

const section = async () =>
  within(await screen.findByRole('region', { name: 'Convites pendentes' }))

async function invite(user: ReturnType<typeof openMembers>['user']) {
  await user.click(await screen.findByRole('button', { name: 'Convidar' }))
  await user.type(await screen.findByLabelText('E-mail'), 'davi@x.com')
  await user.click(screen.getByRole('combobox', { name: 'Papel' }))
  await user.click(await screen.findByRole('option', { name: 'Editor' }))
  await user.click(screen.getByRole('button', { name: 'Enviar convite' }))
}

describe('convites na aba Membros', () => {
  it('MEMB-01 convidar por e-mail e papel põe o convite na lista', async () => {
    const { user, bodies } = openMembers()
    await invite(user)
    expect(await screen.findByText('Convite enviado')).toBeVisible()
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    )
    const row = within(
      (await (await section()).findByText('davi@x.com')).closest(
        'tr',
      ) as HTMLElement,
    )
    expect(row.getByText('Editor')).toBeVisible()
    expect(row.getByText('Pendente')).toBeVisible()
    expect(row.getByText('vence em 7 dias')).toBeVisible()
    expect(bodies).toEqual([{ email: 'davi@x.com', role: 'EDITOR' }])
  })

  it('MEMB-01 mostra no campo quando a pessoa já está na organização', async () => {
    const { user } = openMembers({
      refuse: { code: 'ALREADY_MEMBER', message: MESSAGES.alreadyMember },
    })
    await invite(user)
    await screen.findByText('Esta pessoa já está na organização')
    expect(screen.getByLabelText('E-mail')).toHaveAttribute(
      'aria-invalid',
      'true',
    )
  })

  it('CONTA-08 avisa quando o convite foi criado e o e-mail não saiu', async () => {
    const { user } = openMembers({ emailSent: false })
    await invite(user)
    expect(
      await screen.findByText(MESSAGES.invitationEmailFailed),
    ).toBeVisible()
  })

  it('MEMB-01 reenviar renova o prazo e cancelar tira da lista', async () => {
    const { user } = openMembers()
    const list = await section()
    expect(await list.findByText('vencido')).toBeVisible()
    await user.click(
      list.getByRole('button', { name: 'Reenviar convite para eva@x.com' }),
    )
    expect(await list.findByText('vence em 7 dias')).toBeVisible()
    await user.click(
      list.getByRole('button', { name: 'Cancelar convite para eva@x.com' }),
    )
    expect(await list.findByText('Nenhum convite pendente')).toBeVisible()
  })

  it('SEG-04 mostra os lugares ocupados e atualiza ao convidar e cancelar', async () => {
    const { user } = openMembers()
    const usage = (used: number) =>
      screen.findByText(MESSAGES.memberUsage(used, 25))
    expect(await usage(2)).toBeVisible()
    await invite(user)
    expect(await usage(3)).toBeVisible()
    await user.click(
      screen.getByRole('button', { name: 'Cancelar convite para eva@x.com' }),
    )
    expect(await usage(2)).toBeVisible()
  })

  it('SEG-04 no limite, a janela mostra o motivo e continua aberta', async () => {
    const message = MESSAGES.memberLimitReached(25)
    const { user } = openMembers({
      refuse: { code: 'MEMBER_LIMIT_REACHED', message },
    })
    await invite(user)
    const dialog = await screen.findByRole('dialog', { name: 'Convidar' })
    expect(await within(dialog).findByText(message)).toBeVisible()
  })

  it('MEMB-01 a validade conta os dias que faltam', () => {
    const now = Date.parse('2026-01-01T00:00:00Z')
    const at = (ms: number) =>
      expiryLabel(new Date(now + ms).toISOString(), now)
    expect(at(0)).toBe('vencido')
    expect(at(1)).toBe('vence em até 1 dia')
    expect(at(DAY + 1)).toBe('vence em 2 dias')
  })

  it('MEMB-01 o endereço antigo da aba Usuários abre Membros', async () => {
    const { router } = renderApp('/configuracoes/usuarios', {
      handlers: [sessionHandler(makeUser()), usersHandler()],
    })
    await screen.findByRole('tab', { name: 'Membros' })
    expect(router.state.location.pathname).toMatch(/\/configuracoes\/membros$/)
  })
})

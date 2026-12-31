import {
  type InvitationLinkDto,
  MESSAGES,
  type SessionUserDto,
} from '@ninbi/contracts'
import { screen, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { HOME, makeOrganization, makeUser, renderApp } from '@/test/renderApp'

const TOKEN = 'token-do-convite'

/** Servidor com sessão em memória: entrar, sair e aceitar mudam o que `/me` responde. */
function openInvitation(
  options: {
    link?: Partial<InvitationLinkDto>
    session?: SessionUserDto | null
  } = {},
) {
  const invitation: InvitationLinkDto = {
    email: 'ana@x.com',
    role: 'EDITOR',
    organizationName: 'Loja Aurora',
    invitedBy: 'Bruno Lima',
    hasAccount: true,
    ...options.link,
  }
  let session = options.session ?? null
  const calls: [string, unknown][] = []
  const record = async (name: string, request: Request) => {
    calls.push([name, await request.json()])
  }
  const view = renderApp(`/convite#${TOKEN}`, {
    handlers: [
      http.get('/api/auth/me', () =>
        session
          ? HttpResponse.json(session)
          : HttpResponse.json(
              { code: 'UNAUTHENTICATED', message: 'x' },
              { status: 401 },
            ),
      ),
      http.get('/api/dashboards', () => HttpResponse.json([])),
      http.post('/api/invitations/link', () => HttpResponse.json(invitation)),
      http.post('/api/auth/login', () => {
        session = makeUser({ organizations: [] })
        return HttpResponse.json(session)
      }),
      http.post('/api/auth/logout', () => {
        session = null
        return new HttpResponse(null, { status: 204 })
      }),
      http.post('/api/invitations/accept', async ({ request }) => {
        await record('accept', request)
        const organization = makeOrganization({ role: 'EDITOR' })
        session = makeUser({ organizations: [organization] })
        return HttpResponse.json(organization)
      }),
      http.post('/api/invitations/signup', async ({ request }) => {
        await record('signup', request)
        session = makeUser({ role: 'EDITOR' })
        return HttpResponse.json(session, { status: 201 })
      }),
    ],
  })
  return { ...view, calls }
}

describe('convite', () => {
  it('MEMB-02 sem conta, pede nome e senha e entra na organização', async () => {
    const { user, router, calls } = openInvitation({
      link: { hasAccount: false },
    })
    await screen.findByRole('heading', { name: 'Convite para Loja Aurora' })
    expect(screen.getByText(/Bruno Lima convidou você como/)).toHaveTextContent(
      'Editor',
    )
    expect(screen.getByLabelText('E-mail')).toHaveValue('ana@x.com')
    await user.type(screen.getByLabelText('Nome'), 'Ana')
    await user.type(screen.getByLabelText('Senha'), 'senha-nova-456')
    await user.type(screen.getByLabelText('Repita a senha'), 'senha-nova-456')
    await user.click(
      screen.getByRole('button', { name: 'Criar conta e entrar' }),
    )
    await waitFor(() => expect(router.state.location.pathname).toBe(HOME))
    expect(calls).toEqual([
      [
        'signup',
        {
          token: TOKEN,
          name: 'Ana',
          password: 'senha-nova-456',
          confirmPassword: 'senha-nova-456',
        },
      ],
    ])
  })

  it('MEMB-02 com conta, entra e volta ao convite para aceitar, sem o token no endereço do login', async () => {
    const { user, router, calls } = openInvitation()
    await user.click(
      await screen.findByRole('link', { name: 'Entrar para aceitar' }),
    )
    await user.type(await screen.findByLabelText('E-mail'), 'ana@x.com')
    const { pathname, search, hash } = router.state.location
    expect([pathname, search, hash]).toEqual(['/entrar', '', ''])
    await user.type(screen.getByLabelText('Senha'), 'senha-correta-123')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))
    await user.click(
      await screen.findByRole('button', { name: 'Aceitar convite' }),
    )
    await waitFor(() => expect(router.state.location.pathname).toBe(HOME))
    expect(calls).toEqual([['accept', { token: TOKEN }]])
  })

  it('MEMB-03 logado com outro e-mail, recusa e deixa sair sem perder o convite', async () => {
    const { user, router } = openInvitation({
      session: makeUser({ email: 'outra@x.com' }),
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este convite é para outro e-mail',
    )
    expect(
      screen.queryByRole('button', { name: 'Aceitar convite' }),
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Sair' }))
    await screen.findByRole('link', { name: 'Entrar para aceitar' })
    expect(router.state.location.hash).toBe(`#${TOKEN}`)
  })

  it('MEMB-01 convite cancelado ou vencido não abre', async () => {
    renderApp(`/convite#${TOKEN}`, {
      handlers: [
        http.get('/api/auth/me', () => HttpResponse.json(makeUser())),
        http.post('/api/invitations/link', () =>
          HttpResponse.json(
            { code: 'LINK_INVALID', message: MESSAGES.linkInvalid },
            { status: 410 },
          ),
        ),
      ],
    })
    await screen.findByRole('heading', { name: 'Este link não vale mais' })
    expect(screen.getByText(/enviar o convite de novo/)).toBeVisible()
  })
})

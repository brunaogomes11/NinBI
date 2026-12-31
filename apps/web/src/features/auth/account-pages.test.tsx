import { MESSAGES } from '@ninbi/contracts'
import { screen, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import {
  HOME,
  makeUser,
  noSessionHandler,
  renderApp,
  sessionHandler,
} from '@/test/renderApp'

const TOKEN = 'token-do-link'
const invalid = () =>
  HttpResponse.json(
    { code: 'LINK_INVALID', message: MESSAGES.linkInvalid },
    { status: 410 },
  )

/** `POST` que guarda os corpos recebidos. */
function post(
  path: string,
  bodies: unknown[],
  respond: () => Response = () => new HttpResponse(null, { status: 204 }),
) {
  return http.post(path, async ({ request }) => {
    bodies.push(await request.json())
    return respond()
  })
}

describe('criar conta', () => {
  it('CONTA-01 pede nome, e-mail e organização, sem senha, e reenvia o link', async () => {
    const bodies: unknown[] = []
    const { user } = renderApp('/cadastro', {
      handlers: [noSessionHandler(), post('/api/auth/signup', bodies)],
    })
    await user.type(await screen.findByLabelText('Nome'), 'Davi')
    expect(screen.queryByLabelText(/Senha/)).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('E-mail'), 'davi@x.com')
    await user.type(screen.getByLabelText('Nome da organização'), 'Oficina')
    await user.click(screen.getByRole('button', { name: 'Criar conta' }))

    await screen.findByRole('heading', { name: 'Confira seu e-mail' })
    expect(screen.getByRole('status')).toHaveTextContent(
      'Enviamos um link para o seu e-mail',
    )
    await user.click(screen.getByRole('button', { name: 'Enviar de novo' }))
    expect(await screen.findByText('Pedido enviado de novo')).toBeVisible()
    const body = {
      name: 'Davi',
      email: 'davi@x.com',
      organizationName: 'Oficina',
    }
    expect(bodies).toEqual([body, body])
  })

  it('CONTA-06 mostra o aviso de muitos pedidos sem sair do formulário', async () => {
    const { user } = renderApp('/cadastro', {
      handlers: [
        noSessionHandler(),
        post('/api/auth/signup', [], () =>
          HttpResponse.json(
            { code: 'TOO_MANY_ATTEMPTS', message: MESSAGES.tooManyLinks },
            { status: 429 },
          ),
        ),
      ],
    })
    await user.type(await screen.findByLabelText('Nome'), 'Davi')
    await user.type(screen.getByLabelText('E-mail'), 'davi@x.com')
    await user.type(screen.getByLabelText('Nome da organização'), 'Oficina')
    await user.click(screen.getByRole('button', { name: 'Criar conta' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Muitos pedidos. Tente novamente em uma hora.',
    )
  })

  it('CONTA-03 o link pede só a senha e abre a organização nova', async () => {
    const bodies: unknown[] = []
    const links: unknown[] = []
    const { user, router } = renderApp(`/cadastro/senha#${TOKEN}`, {
      handlers: [
        noSessionHandler(),
        post('/api/auth/signup/link', links, () =>
          HttpResponse.json({
            email: 'ana@x.com',
            organizationName: 'Loja Aurora',
          }),
        ),
        post('/api/auth/signup/complete', bodies, () =>
          HttpResponse.json(makeUser(), { status: 201 }),
        ),
      ],
    })
    await screen.findByText(/criar a organização Loja Aurora/)
    expect(links).toEqual([{ token: TOKEN }])
    expect(screen.getByLabelText('E-mail')).toHaveValue('ana@x.com')
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('readonly')
    await user.type(screen.getByLabelText('Senha'), 'senha-nova-456')
    await user.type(screen.getByLabelText('Repita a senha'), 'outra-senha')
    const submit = screen.getByRole('button', { name: 'Criar conta e entrar' })
    await user.click(submit)
    expect(await screen.findByText(MESSAGES.passwordsMismatch)).toBeVisible()
    expect(bodies).toEqual([])
    await user.clear(screen.getByLabelText('Repita a senha'))
    await user.type(screen.getByLabelText('Repita a senha'), 'senha-nova-456')
    await user.click(submit)
    await waitFor(() => expect(router.state.location.pathname).toBe(HOME))
    expect(router.state.location.hash).toBe('')
    expect(bodies).toEqual([
      {
        token: TOKEN,
        password: 'senha-nova-456',
        confirmPassword: 'senha-nova-456',
      },
    ])
  })

  it.each([
    ['/cadastro/senha', '/api/auth/signup/link', '/cadastro'],
    ['/nova-senha', '/api/auth/password-reset/link', '/esqueci-senha'],
  ])(
    'CONTA-04 %s com link vencido oferece pedir outro',
    async (page, api, next) => {
      const { user, router } = renderApp(`${page}#${TOKEN}`, {
        handlers: [noSessionHandler(), post(api, [], invalid)],
      })
      await screen.findByRole('heading', { name: 'Este link não vale mais' })
      await user.click(screen.getByRole('link', { name: 'Pedir outro link' }))
      await waitFor(() => expect(router.state.location.pathname).toBe(next))
    },
  )

  it('CONTA-04 falha da API não é confundida com link vencido', async () => {
    let calls = 0
    const { user } = renderApp(`/nova-senha#${TOKEN}`, {
      handlers: [
        post('/api/auth/password-reset/link', [], () => {
          calls += 1
          return calls === 1
            ? HttpResponse.json(
                { code: 'INTERNAL_ERROR', message: MESSAGES.internalError },
                { status: 500 },
              )
            : HttpResponse.json({ email: 'ana@x.com' })
        }),
      ],
    })
    await user.click(
      await screen.findByRole('button', { name: 'Tentar novamente' }),
    )
    expect(await screen.findByLabelText('E-mail')).toHaveValue('ana@x.com')
  })
})

describe('esqueci minha senha', () => {
  it('CONTA-07 a mensagem não diz se a conta existe', async () => {
    const bodies: unknown[] = []
    const { user } = renderApp('/esqueci-senha', {
      handlers: [noSessionHandler(), post('/api/auth/password-reset', bodies)],
    })
    await user.type(await screen.findByLabelText('E-mail'), 'x@x.com')
    await user.click(screen.getByRole('button', { name: 'Enviar link' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Se houver uma conta com este e-mail',
    )
    expect(bodies).toEqual([{ email: 'x@x.com' }])
  })

  it('CONTA-07 definir a nova senha volta ao login, mesmo com sessão aberta antes', async () => {
    let ended = false
    const { user, router } = renderApp(`/nova-senha#${TOKEN}`, {
      handlers: [
        http.get('/api/auth/me', () =>
          ended
            ? HttpResponse.json(
                { code: 'UNAUTHENTICATED', message: 'x' },
                { status: 401 },
              )
            : HttpResponse.json(makeUser()),
        ),
        post('/api/auth/password-reset/link', [], () =>
          HttpResponse.json({ email: 'ana@x.com' }),
        ),
        post('/api/auth/password-reset/complete', [], () => {
          ended = true
          return new HttpResponse(null, { status: 204 })
        }),
      ],
    })
    await user.type(await screen.findByLabelText('Senha'), 'senha-nova-456')
    await user.type(screen.getByLabelText('Repita a senha'), 'senha-nova-456')
    await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }))
    await screen.findByRole('heading', { name: 'Entrar' })
    expect(router.state.location.pathname).toBe('/entrar')
    expect(screen.getByText(MESSAGES.passwordReset)).toBeVisible()
  })

  it('quem já entrou não vê o cadastro', async () => {
    const { router } = renderApp('/cadastro', {
      handlers: [
        sessionHandler(makeUser()),
        http.get('/api/dashboards', () => HttpResponse.json([])),
      ],
    })
    await waitFor(() => expect(router.state.location.pathname).toBe(HOME))
  })
})

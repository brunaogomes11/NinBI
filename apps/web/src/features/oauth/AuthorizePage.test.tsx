import type { OAuthAuthorizeInfoDto } from '@ninbi/contracts'
import { screen, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  makeOrganization,
  makeUser,
  renderApp,
  sessionHandler,
  setupStatusHandler,
} from '@/test/renderApp'
import { server } from '@/test/server'
import { leaveApp } from './leave-app'

vi.mock('./leave-app', () => ({ leaveApp: vi.fn() }))

const QUERY =
  'client_id=c-1&redirect_uri=http%3A%2F%2F127.0.0.1%3A3000%2Fcb&response_type=code&code_challenge=abc&code_challenge_method=S256&state=xyz'
const PATH = `/oauth/autorizar?${QUERY}`

const info: OAuthAuthorizeInfoDto = {
  clientId: 'c-1',
  clientName: 'Claude Code',
  redirectOrigin: 'http://127.0.0.1:3000',
  userName: 'Ana Souza',
}

function infoHandler(seen: URLSearchParams[] = []) {
  return http.get('/api/oauth/authorize/info', ({ request }) => {
    seen.push(new URL(request.url).searchParams)
    return HttpResponse.json(info)
  })
}

beforeEach(() => {
  vi.mocked(leaveApp).mockClear()
})

describe('AuthorizePage', () => {
  it('MCPS-03 sem sessão leva ao login e volta para a autorização com os mesmos parâmetros', async () => {
    let loggedIn = false
    server.use(
      http.get('/api/auth/me', () =>
        loggedIn
          ? HttpResponse.json(makeUser({ role: 'EDITOR' }))
          : HttpResponse.json(
              {
                code: 'UNAUTHENTICATED',
                message: 'Sessão expirada. Entre novamente.',
              },
              { status: 401 },
            ),
      ),
      http.post('/api/auth/login', () => {
        loggedIn = true
        return HttpResponse.json(makeUser({ role: 'EDITOR' }))
      }),
    )
    const seen: URLSearchParams[] = []
    const { user, router } = renderApp(PATH, {
      handlers: [setupStatusHandler(false), infoHandler(seen)],
    })

    await screen.findByRole('heading', { name: 'Entrar' })
    expect(router.state.location.pathname).toBe('/entrar')
    expect(router.state.location.search).toBe(
      `?voltar=${encodeURIComponent(PATH)}`,
    )

    await user.type(screen.getByLabelText('E-mail'), 'ana@x.com')
    await user.type(screen.getByLabelText('Senha'), 'senha-correta-123')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    await screen.findByRole('heading', { name: 'Autorizar aplicativo' })
    expect(router.state.location.pathname).toBe('/oauth/autorizar')
    await screen.findByText('Claude Code')
    expect(seen.at(-1)?.get('state')).toBe('xyz')
    expect(seen.at(-1)?.get('code_challenge')).toBe('abc')
  })

  it('MCPS-03 mostra o aplicativo, o usuário e o que o papel permite; Autorizar segue a URL devolvida', async () => {
    const bodies: Record<string, string>[] = []
    const { user } = renderApp(PATH, {
      handlers: [
        setupStatusHandler(false),
        sessionHandler(makeUser({ role: 'EDITOR' })),
        infoHandler(),
        http.post('/api/oauth/authorize', async ({ request }) => {
          bodies.push((await request.json()) as Record<string, string>)
          return HttpResponse.json({
            redirectUrl: 'http://127.0.0.1:3000/cb?code=k&state=xyz',
          })
        }),
      ],
    })

    expect(await screen.findByText('Claude Code')).toBeInTheDocument()
    expect(screen.getByText('Ana Souza')).toBeInTheDocument()
    expect(screen.getByText(/\(Editor\)/)).toBeInTheDocument()
    expect(
      screen.getByText(
        'Ver e criar dashboards e alterar os que você pode editar',
      ),
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Testar e criar conexões de banco'),
    ).not.toBeInTheDocument()
    expect(
      screen.getByText(/você volta para http:\/\/127\.0\.0\.1:3000/),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Autorizar' }))
    await waitFor(() =>
      expect(leaveApp).toHaveBeenCalledWith(
        'http://127.0.0.1:3000/cb?code=k&state=xyz',
      ),
    )
    expect(bodies[0]).toMatchObject({
      client_id: 'c-1',
      state: 'xyz',
      decision: 'allow',
      organizationId: 'org-aurora',
    })
  })

  it('TROCA-07 com várias organizações, só autoriza depois de escolher uma', async () => {
    const bodies: Record<string, string>[] = []
    const { user } = renderApp(PATH, {
      handlers: [
        setupStatusHandler(false),
        sessionHandler(
          makeUser({
            organizations: [
              makeOrganization(),
              makeOrganization({
                id: 'org-boreal',
                name: 'Boreal',
                slug: 'boreal',
                role: 'VIEWER',
              }),
            ],
          }),
        ),
        infoHandler(),
        http.post('/api/oauth/authorize', async ({ request }) => {
          bodies.push((await request.json()) as Record<string, string>)
          return HttpResponse.json({ redirectUrl: 'http://127.0.0.1:3000/cb' })
        }),
      ],
    })
    const allow = await screen.findByRole('button', { name: 'Autorizar' })
    expect(allow).toBeDisabled()
    await user.click(screen.getByRole('combobox', { name: 'Organização' }))
    await user.click(await screen.findByRole('option', { name: 'Boreal' }))
    expect(screen.getByText(/\(Visualizador\)/)).toBeInTheDocument()
    await user.click(allow)
    await waitFor(() => expect(leaveApp).toHaveBeenCalled())
    expect(bodies[0]?.organizationId).toBe('org-boreal')
  })

  it('TROCA-07 sem organização nenhuma não dá para autorizar', async () => {
    renderApp(PATH, {
      handlers: [
        setupStatusHandler(false),
        sessionHandler(makeUser({ organizations: [] })),
        infoHandler(),
      ],
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Você não está em nenhuma organização',
    )
    expect(screen.getByRole('button', { name: 'Autorizar' })).toBeDisabled()
  })

  it('MCPS-05 Recusar manda a decisão deny e segue a URL de erro', async () => {
    const bodies: Record<string, string>[] = []
    const { user } = renderApp(PATH, {
      handlers: [
        setupStatusHandler(false),
        sessionHandler(makeUser({ role: 'VIEWER' })),
        infoHandler(),
        http.post('/api/oauth/authorize', async ({ request }) => {
          bodies.push((await request.json()) as Record<string, string>)
          return HttpResponse.json({
            redirectUrl:
              'http://127.0.0.1:3000/cb?error=access_denied&state=xyz',
          })
        }),
      ],
    })
    await user.click(await screen.findByRole('button', { name: 'Recusar' }))
    await waitFor(() =>
      expect(leaveApp).toHaveBeenCalledWith(
        'http://127.0.0.1:3000/cb?error=access_denied&state=xyz',
      ),
    )
    expect(bodies[0]?.decision).toBe('deny')
  })

  it('MCPS-05 cliente inválido mostra o erro sem botões e sem redirecionar', async () => {
    renderApp(PATH, {
      handlers: [
        setupStatusHandler(false),
        sessionHandler(makeUser()),
        http.get('/api/oauth/authorize/info', () =>
          HttpResponse.json(
            {
              code: 'VALIDATION_ERROR',
              message:
                'Aplicativo desconhecido. Volte ao aplicativo e tente conectar de novo.',
            },
            { status: 400 },
          ),
        ),
      ],
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Aplicativo desconhecido',
    )
    expect(
      screen.queryByRole('button', { name: 'Autorizar' }),
    ).not.toBeInTheDocument()
    expect(leaveApp).not.toHaveBeenCalled()
  })

  it('senha provisória leva a definir a senha antes de autorizar', async () => {
    const { router } = renderApp(PATH, {
      handlers: [
        setupStatusHandler(false),
        sessionHandler(makeUser({ mustChangePassword: true })),
        infoHandler(),
      ],
    })
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/definir-senha'),
    )
  })
})

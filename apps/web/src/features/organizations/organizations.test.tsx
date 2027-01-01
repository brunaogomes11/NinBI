import {
  MESSAGES,
  ORGANIZATION_HEADER,
  type SessionUserDto,
} from '@ninbi/contracts'
import { act, screen, waitFor, within } from '@testing-library/react'
import { HttpResponse, http, type RequestHandler } from 'msw'
import { describe, expect, it } from 'vitest'
import { RAIL_STORAGE_KEY } from '@/features/shell/useSidebarRail'
import { makeOrganization, makeUser, renderApp } from '@/test/renderApp'
import { server } from '@/test/server'
import { LAST_ORGANIZATION_KEY } from './last-organization'

const AURORA = makeOrganization()
const BOREAL = makeOrganization({
  id: 'org-boreal',
  name: 'Boreal',
  slug: 'boreal',
  role: 'VIEWER',
})

/** Cada organização responde um dashboard com o próprio nome; `hold` segura a resposta de uma delas. */
function openApp(
  path: string,
  {
    organizations = [AURORA, BOREAL],
    handlers = [],
    hold,
  }: {
    organizations?: SessionUserDto['organizations']
    handlers?: RequestHandler[]
    hold?: { id: string; until: Promise<void> }
  } = {},
) {
  const seen: (string | null)[] = []
  const session = makeUser({ organizations })
  const view = renderApp(path, {
    handlers: [
      ...handlers,
      http.get('/api/auth/me', () => HttpResponse.json(session)),
      http.get('/api/sidebar', async ({ request }) => {
        const id = request.headers.get(ORGANIZATION_HEADER)
        seen.push(id)
        if (hold?.id === id) await hold.until
        return HttpResponse.json({
          items: [
            {
              type: 'dashboard',
              id: `d-${id}`,
              name: `Painel ${id}`,
              icon: null,
              canChangeIcon: false,
            },
          ],
          shared: [],
        })
      }),
      http.get('/api/connections', () => HttpResponse.json([])),
      http.get('/api/mcp/connections', () => HttpResponse.json([])),
    ],
  })
  return { ...view, seen, session }
}

const pathOf = (view: ReturnType<typeof openApp>) => {
  const { pathname, search, hash } = view.router.state.location
  return pathname + search + hash
}
const sidebar = () => screen.findByRole('navigation', { name: 'Barra lateral' })
const switcher = (name = 'Organização Loja Aurora, Admin') =>
  screen.findByRole('button', { name })

describe('seletor de organização', () => {
  it('TROCA-01 mostra a atual com o papel, as outras e Nova organização', async () => {
    const { user } = openApp('/o/loja-aurora')
    const button = await switcher()
    expect(button).toHaveTextContent('Loja AuroraAdmin')
    await user.click(button)
    const items = await screen.findAllByRole('menuitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'Loja Aurora',
      'Boreal',
      'Nova organização',
    ])
    expect(items[0]).toHaveAttribute('aria-current', 'true')
    expect(items[1]).not.toHaveAttribute('aria-current')
  })

  it('TROCA-01 aparece mesmo com uma organização só', async () => {
    const { user } = openApp('/o/loja-aurora', { organizations: [AURORA] })
    await user.click(await switcher())
    const items = await screen.findAllByRole('menuitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'Loja Aurora',
      'Nova organização',
    ])
  })

  it('TROCA-01 com o menu recolhido vira um botão só com as iniciais', async () => {
    localStorage.setItem(RAIL_STORAGE_KEY, '1')
    const { user } = openApp('/o/loja-aurora')
    const button = await switcher()
    expect(button).toHaveTextContent('')
    expect(button.querySelector('[data-initials="LA"]')).toBeInTheDocument()
    await user.click(button)
    expect(
      await screen.findByRole('menuitem', { name: 'Boreal' }),
    ).toBeInTheDocument()
  })

  it('TROCA-02 trocar abre a página inicial da outra, sem dado da anterior nem durante o carregamento', async () => {
    let release = () => {}
    const until = new Promise<void>((resolve) => {
      release = resolve
    })
    const view = openApp('/o/loja-aurora/configuracoes/conexoes', {
      hold: { id: 'org-boreal', until },
    })
    expect(
      await within(await sidebar()).findByText('Painel org-aurora'),
    ).toBeInTheDocument()
    await view.user.click(await switcher())
    await view.user.click(
      await screen.findByRole('menuitem', { name: 'Boreal' }),
    )

    await switcher('Organização Boreal, Visualizador')
    expect(pathOf(view)).toBe('/o/boreal')
    await waitFor(() => expect(view.seen.at(-1)).toBe('org-boreal'))
    expect(document.body).not.toHaveTextContent('Painel org-aurora')

    release()
    expect(
      await within(await sidebar()).findByText('Painel org-boreal'),
    ).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent('Painel org-aurora')
  })

  it('TROCA-02 a resposta atrasada da organização anterior não aparece na nova', async () => {
    let release = () => {}
    const until = new Promise<void>((resolve) => {
      release = resolve
    })
    const view = openApp('/o/loja-aurora', {
      hold: { id: 'org-aurora', until },
    })
    await switcher()
    await waitFor(() => expect(view.seen).toContain('org-aurora'))
    await act(() => view.router.navigate('/o/boreal'))
    await within(await sidebar()).findByText('Painel org-boreal')
    release()
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(document.body).not.toHaveTextContent('Painel org-aurora')
  })

  it('TROCA-03 cada pedido leva a organização da URL, e os da pessoa não dependem dela', async () => {
    const view = openApp('/o/boreal')
    await within(await sidebar()).findByText('Painel org-boreal')
    expect(new Set(view.seen)).toEqual(new Set(['org-boreal']))
    await act(() => view.router.navigate('/o/loja-aurora'))
    await within(await sidebar()).findByText('Painel org-aurora')
    expect(view.seen.at(-1)).toBe('org-aurora')
  })
})

describe('organização que não se pode abrir', () => {
  it('TROCA-04 endereço de organização desconhecida mostra Organização não encontrada, sem pedir nada dela', async () => {
    const view = openApp('/o/alheia/dashboards/d-1')
    expect(
      await screen.findByRole('heading', {
        name: 'Organização não encontrada',
      }),
    ).toBeInTheDocument()
    expect(view.seen).toEqual([])
    await view.user.click(
      screen.getByRole('link', { name: 'Ir para a página inicial' }),
    )
    await switcher()
    expect(pathOf(view)).toBe('/o/loja-aurora')
  })

  it('TROCA-04 quem perde a organização com ela aberta vê a mesma página', async () => {
    let removed = false
    const view = openApp('/o/loja-aurora', {
      handlers: [
        http.get('/api/auth/me', () =>
          HttpResponse.json(
            makeUser({ organizations: removed ? [BOREAL] : [AURORA, BOREAL] }),
          ),
        ),
        http.get('/api/connections', () =>
          HttpResponse.json(
            {
              code: 'ORGANIZATION_NOT_FOUND',
              message: MESSAGES.organizationNotFound,
            },
            { status: 404 },
          ),
        ),
      ],
    })
    await switcher()
    removed = true
    await act(() =>
      view.router.navigate('/o/loja-aurora/configuracoes/conexoes'),
    )
    expect(
      await screen.findByRole('heading', {
        name: 'Organização não encontrada',
      }),
    ).toBeInTheDocument()
  })

  it('TROCA-06 sem nenhuma organização mostra Nova organização e Sair', async () => {
    const view = openApp('/', { organizations: [] })
    expect(
      await screen.findByRole('heading', {
        name: 'Você não está em nenhuma organização',
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Nova organização' }),
    ).toBeInTheDocument()
    let loggedOut = false
    server.use(
      http.post('/api/auth/logout', () => {
        loggedOut = true
        return new HttpResponse(null, { status: 204 })
      }),
    )
    await view.user.click(screen.getByRole('button', { name: 'Sair' }))
    await screen.findByRole('heading', { name: 'Entrar' })
    expect(loggedOut).toBe(true)
  })
})

describe('nova organização', () => {
  const NOVA = makeOrganization({ id: 'org-nova', name: 'Nova', slug: 'nova' })

  it('TROCA-05 cria pelo seletor e abre a página inicial dela', async () => {
    const bodies: unknown[] = []
    const view = openApp('/o/boreal', {
      handlers: [
        http.post('/api/organizations', async ({ request }) => {
          bodies.push(await request.json())
          return HttpResponse.json(NOVA, { status: 201 })
        }),
      ],
    })
    await view.user.click(await switcher('Organização Boreal, Visualizador'))
    await view.user.click(
      await screen.findByRole('menuitem', { name: 'Nova organização' }),
    )
    const dialog = await screen.findByRole('dialog', {
      name: 'Nova organização',
    })
    await view.user.click(within(dialog).getByRole('button', { name: 'Criar' }))
    expect(
      await within(dialog).findByText(MESSAGES.organizationNameInvalid),
    ).toBeInTheDocument()
    expect(bodies).toEqual([])
    await view.user.type(within(dialog).getByLabelText('Nome'), ' Nova ')
    await view.user.click(within(dialog).getByRole('button', { name: 'Criar' }))

    await switcher('Organização Nova, Admin')
    expect(pathOf(view)).toBe('/o/nova')
    expect(bodies).toEqual([{ name: 'Nova' }])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('TROCA-05 no limite, o diálogo fica aberto com o motivo', async () => {
    const message = MESSAGES.organizationLimitReached(3)
    const view = openApp('/', {
      organizations: [],
      handlers: [
        http.post('/api/organizations', () =>
          HttpResponse.json(
            { code: 'ORGANIZATION_LIMIT_REACHED', message },
            { status: 409 },
          ),
        ),
      ],
    })
    await view.user.click(
      await screen.findByRole('button', { name: 'Nova organização' }),
    )
    await view.user.type(await screen.findByLabelText('Nome'), 'Quarta')
    await view.user.click(screen.getByRole('button', { name: 'Criar' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByLabelText('Nome')).toHaveValue('Quarta')
  })
})

describe('endereços antigos', () => {
  it.each([
    ['/', ''],
    ['/configuracoes/conexoes', '/configuracoes/conexoes'],
    ['/dashboards/d-9?editar=1#fim', '/dashboards/d-9?editar=1#fim'],
  ])(
    'MIG-03 %s abre o mesmo endereço na única organização',
    async (path, expected) => {
      const view = openApp(path, {
        organizations: [AURORA],
        handlers: [
          http.get('/api/dashboards/d-9', () => new Promise(() => {})),
        ],
      })
      await switcher()
      expect(pathOf(view)).toBe(`/o/loja-aurora${expected}`)
    },
  )

  it('MIG-03 com várias, abre na última usada', async () => {
    const first = openApp('/o/boreal')
    await switcher('Organização Boreal, Visualizador')
    expect(localStorage.getItem(LAST_ORGANIZATION_KEY)).toBe('org-boreal')
    first.unmount()

    const view = openApp('/configuracoes/aplicativos', {
      handlers: [
        http.get('/api/oauth/grants', () => HttpResponse.json([])),
        http.get('/api/oauth/mcp-info', () =>
          HttpResponse.json({ enabled: false, url: null }),
        ),
      ],
    })
    await switcher('Organização Boreal, Visualizador')
    expect(pathOf(view)).toBe('/o/boreal/configuracoes/aplicativos')
  })

  it('MIG-03 se a pessoa saiu da última usada, abre a mais antiga', async () => {
    localStorage.setItem(LAST_ORGANIZATION_KEY, 'org-que-saiu')
    const view = openApp('/')
    await switcher()
    expect(pathOf(view)).toBe('/o/loja-aurora')
  })
})

describe('cadastro fechado', () => {
  const closed = (organizations: SessionUserDto['organizations']) =>
    http.get('/api/auth/me', () =>
      HttpResponse.json(
        makeUser({ organizations, canCreateOrganizations: undefined }),
      ),
    )

  it('PLAT-06 o seletor mostra as organizações, sem "Nova organização"', async () => {
    const { user } = openApp('/o/loja-aurora', {
      handlers: [closed([AURORA, BOREAL])],
    })
    await user.click(
      await screen.findByRole('button', { name: /^Organização Loja Aurora/ }),
    )
    expect(screen.getByRole('menuitem', { name: 'Boreal' })).toBeVisible()
    expect(
      screen.queryByRole('menuitem', { name: 'Nova organização' }),
    ).toBeNull()
  })

  it('PLAT-06 quem não está em nenhuma é orientado a pedir convite', async () => {
    openApp('/', { handlers: [closed([])] })
    expect(
      await screen.findByText(MESSAGES.noOrganizationInviteHint),
    ).toBeVisible()
    expect(
      screen.queryByRole('button', { name: 'Nova organização' }),
    ).toBeNull()
  })
})

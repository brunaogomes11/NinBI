import {
  MESSAGES,
  type Role,
  SIDEBAR_ICONS,
  type SidebarDto,
  type SidebarIcon,
} from '@ninbi/contracts'
import { screen, waitFor, within } from '@testing-library/react'
import { delay, HttpResponse, http, type RequestHandler } from 'msw'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from '@/features/shell/AppShell'
import { RAIL_STORAGE_KEY } from '@/features/shell/useSidebarRail'
import {
  type SavedSidebar,
  sidebarHandler,
  sidebarSaveHandler,
} from '@/test/fixtures/dashboards'
import {
  HOME,
  makeUser,
  renderApp,
  sessionHandler,
  setupStatusHandler,
} from '@/test/renderApp'
import { DashboardIconDialog, searchIcons } from './IconPickerDialog'
import { setDashboardIcon } from './layout'

const ITEMS: SidebarDto['items'] = [
  {
    type: 'dashboard',
    id: 'd-1',
    name: 'Vendas Norte',
    icon: null,
    canChangeIcon: true,
  },
  {
    type: 'dashboard',
    id: 'd-2',
    name: 'Frota',
    icon: 'truck',
    canChangeIcon: false,
  },
  {
    type: 'group',
    id: 'g-1',
    name: 'Comercial',
    icon: null,
    items: [
      {
        type: 'dashboard',
        id: 'd-3',
        name: 'Metas',
        icon: 'target',
        canChangeIcon: true,
      },
    ],
  },
  { type: 'group', id: 'g-2', name: 'Vazio', icon: null, items: [] },
]

function open(
  handlers: RequestHandler[] = [],
  {
    role = 'ADMIN' as Role,
    path = '/',
    page = (<p>Página</p>) as ReactNode,
  } = {},
) {
  return renderApp(path, {
    routes: [
      {
        element: <AppShell />,
        children: [{ path: '*', element: page }],
      },
    ],
    handlers: [
      setupStatusHandler(false),
      sessionHandler(makeUser({ role })),
      ...handlers,
      sidebarHandler(ITEMS),
    ],
  })
}

function withIcon(items: SidebarDto['items'], id: string, icon: SidebarIcon) {
  return setDashboardIcon({ items, shared: [] }, id, icon).items
}

const nav = () => within(screen.getByRole('navigation'))
const link = (name: string) => nav().findByRole('link', { name })
const iconOf = (element: HTMLElement) =>
  element.querySelector('[data-icon]')?.getAttribute('data-icon') ?? null

type User = ReturnType<typeof open>['user']

async function openPicker(user: User, name: string) {
  await link('Frota')
  await user.click(nav().getByRole('button', { name: `Ações de ${name}` }))
  await user.click(
    await screen.findByRole('menuitem', { name: 'Trocar ícone' }),
  )
  return within(
    await screen.findByRole('dialog', { name: `Ícone de “${name}”` }),
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('ícones do menu', () => {
  it('MENU-03 só há "…" nos grupos e nos dashboards cujo ícone a pessoa pode trocar', async () => {
    open()
    await link('Frota')

    expect(
      nav().getByRole('button', { name: 'Ações de Vendas Norte' }),
    ).toBeVisible()
    expect(
      nav().getByRole('button', { name: 'Ações de Comercial' }),
    ).toBeVisible()
    expect(nav().queryByRole('button', { name: 'Ações de Frota' })).toBeNull()
  })

  it('MENU-08 sem ícone escolhido o dashboard mostra as iniciais', async () => {
    open()

    expect(
      (await link('Vendas Norte')).querySelector('[data-initials]'),
    ).toHaveAttribute('data-initials', 'VN')
    expect(iconOf(await link('Frota'))).toBe('truck')
  })

  it('MENU-04 MENU-05 escolher um ícone grava no dashboard e mostra no item', async () => {
    const saved: unknown[] = []
    const { user } = open([
      http.get('/api/sidebar', () =>
        HttpResponse.json({
          items: saved.length ? withIcon(ITEMS, 'd-3', 'store') : ITEMS,
          shared: [],
        }),
      ),
      http.put('/api/dashboards/:id/icon', async ({ request, params }) => {
        saved.push([params.id, await request.json()])
        return new HttpResponse(null, { status: 204 })
      }),
    ])
    const dialog = await openPicker(user, 'Metas')

    expect(dialog.getAllByRole('button', { pressed: false })).toHaveLength(
      SIDEBAR_ICONS.length - 1,
    )
    expect(dialog.getByRole('button', { name: 'Meta' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(dialog.getByRole('button', { name: 'Loja' }))

    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(async () => expect(iconOf(await link('Metas'))).toBe('store'))
    await waitFor(() => expect(saved).toEqual([['d-3', { icon: 'store' }]]))
  })

  it('MENU-05 trocar o ícone pela página refaz a carga do menu que a troca cancelou', async () => {
    let loads = 0
    const { user } = open(
      [
        http.get('/api/sidebar', async () => {
          loads += 1
          if (loads === 1) await delay('infinite')
          return HttpResponse.json({ items: ITEMS, shared: [] })
        }),
        http.put(
          '/api/dashboards/:id/icon',
          () => new HttpResponse(null, { status: 204 }),
        ),
      ],
      {
        page: (
          <DashboardIconDialog
            dashboard={{ id: 'd-1', name: 'Vendas Norte', icon: null }}
            onClose={() => {}}
          />
        ),
      },
    )

    await user.click(await screen.findByRole('button', { name: 'Loja' }))

    expect(
      await screen.findByRole('link', { name: 'Frota', hidden: true }),
    ).toBeInTheDocument()
    expect(loads).toBe(2)
  })

  it('MENU-05 MENU-07 o ícone do grupo vai na sidebar do usuário e volta à pasta', async () => {
    const saved: SavedSidebar[] = []
    const { user } = open([sidebarSaveHandler(saved)])

    await user.click(
      (await openPicker(user, 'Comercial')).getByRole('button', {
        name: 'Crescimento',
      }),
    )
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0].items[2]).toMatchObject({ id: 'g-1', icon: 'trending-up' })

    // A resposta de teste devolve o próprio id como nome dos dashboards.
    await user.click(nav().getByRole('button', { name: 'Ações de Comercial' }))
    await user.click(
      await screen.findByRole('menuitem', { name: 'Trocar ícone' }),
    )
    await user.click(
      await screen.findByRole('button', { name: 'Usar a pasta' }),
    )
    await waitFor(() => expect(saved).toHaveLength(2))
    expect(saved[1].items[2]).not.toHaveProperty('icon')
  })

  it('MENU-06 a busca ignora maiúsculas e acentos e avisa quando não acha', async () => {
    expect(searchIcons('FABRICA')).toEqual(['factory'])
    expect(searchIcons('')).toHaveLength(SIDEBAR_ICONS.length)

    const { user } = open()
    const dialog = await openPicker(user, 'Metas')
    await user.type(
      dialog.getByRole('searchbox', { name: 'Buscar ícone' }),
      'zzz',
    )
    expect(dialog.getByRole('status')).toHaveTextContent(MESSAGES.iconNone)
  })

  it('MENU-11 se a gravação falha o ícone anterior volta com um aviso', async () => {
    const { user } = open([
      http.put('/api/dashboards/:id/icon', () =>
        HttpResponse.json({ code: 'X', message: 'x' }, { status: 500 }),
      ),
    ])
    await user.click(
      (await openPicker(user, 'Metas')).getByRole('button', {
        name: 'Usar as iniciais',
      }),
    )

    expect(await screen.findByText(MESSAGES.iconSaveFailed)).toBeInTheDocument()
    expect(iconOf(await link('Metas'))).toBe('target')
  })
})

describe('menu recolhido', () => {
  async function collapse(user: User) {
    await link('Frota')
    await user.click(nav().getByRole('button', { name: 'Recolher menu' }))
  }

  it('MENU-14 MENU-15 MENU-16 recolhe, lembra e expande com os grupos como estavam', async () => {
    const { user, unmount } = open()
    await link('Frota')
    await user.click(nav().getByRole('button', { name: 'Comercial' }))
    await collapse(user)

    expect(screen.getByRole('navigation')).toHaveAttribute('data-rail', 'true')
    expect(localStorage.getItem(RAIL_STORAGE_KEY)).toBe('1')
    unmount()

    const again = open()
    await link('Frota')
    expect(screen.getByRole('navigation')).toHaveAttribute('data-rail', 'true')
    await again.user.click(nav().getByRole('button', { name: 'Expandir menu' }))
    expect(nav().getByRole('button', { name: 'Comercial' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(nav().getByRole('button', { name: 'Vazio' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
  })

  it('MENU-17 cada botão tem o nome do item e o mostra em uma dica no foco', async () => {
    const { user } = open()
    await collapse(user)

    await user.hover(await link('Frota'))

    expect(await screen.findByRole('tooltip')).toHaveTextContent('Frota')
  })

  it('MENU-18 o grupo abre a lista dos dashboards dele e devolve o foco no Esc', async () => {
    const { user } = open()
    await collapse(user)

    await user.click(nav().getByRole('button', { name: 'Comercial' }))
    expect(
      await screen.findByRole('menuitem', { name: 'Metas' }),
    ).toHaveAttribute('href', `${HOME}/dashboards/d-3`)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    expect(nav().getByRole('button', { name: 'Comercial' })).toHaveFocus()

    await user.click(nav().getByRole('button', { name: 'Vazio' }))
    expect(await screen.findByText(MESSAGES.groupEmpty)).toBeInTheDocument()
  })

  it('MENU-19 o grupo do dashboard aberto aparece ativo', async () => {
    localStorage.setItem(RAIL_STORAGE_KEY, '1')
    open([], { path: `${HOME}/dashboards/d-3` })

    expect(
      await nav().findByRole('button', { name: 'Comercial' }),
    ).toHaveAttribute('data-active', 'true')
    expect(nav().getByRole('button', { name: 'Vazio' })).toHaveAttribute(
      'data-active',
      'false',
    )
  })

  it('MENU-20 recolhido fica um botão de tema e Novo dashboard, sem Novo grupo, "…" nem arraste', async () => {
    const { user } = open()
    await collapse(user)

    await user.click(
      nav().getByRole('button', { name: 'Mudar para o tema claro' }),
    )
    expect(document.documentElement).not.toHaveClass('dark')
    expect(nav().getByRole('button', { name: 'Novo dashboard' })).toBeVisible()
    expect(nav().queryByRole('button', { name: 'Novo grupo' })).toBeNull()
    expect(nav().queryByRole('button', { name: /^Ações de/ })).toBeNull()
    expect(await link('Frota')).toHaveAttribute('draggable', 'false')
  })

  it('MENU-21 recolhido a falha vira o botão Tentar novamente com o motivo na dica', async () => {
    localStorage.setItem(RAIL_STORAGE_KEY, '1')
    let failing = true
    const { user } = open([
      http.get('/api/sidebar', () =>
        failing
          ? HttpResponse.json({ code: 'X', message: 'x' }, { status: 500 })
          : HttpResponse.json({ items: ITEMS, shared: [] }),
      ),
    ])
    const retry = await nav().findByRole('button', { name: 'Tentar novamente' })
    await user.hover(retry)
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      MESSAGES.dashboardsLoadFailed,
    )
    failing = false
    await user.click(retry)
    expect(await link('Frota')).toBeInTheDocument()
  })

  it('MENU-24 no celular o menu não recolhe e o estado guardado fica', async () => {
    localStorage.setItem(RAIL_STORAGE_KEY, '1')
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(max-width: 767px)',
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    open()
    await link('Frota')

    expect(screen.getByRole('navigation')).toHaveAttribute('data-rail', 'false')
    expect(
      nav().queryByRole('button', { name: /(Recolher|Expandir) menu/ }),
    ).toBeNull()
    expect(localStorage.getItem(RAIL_STORAGE_KEY)).toBe('1')
  })
})

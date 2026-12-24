import {
  type DashboardDto,
  MESSAGES,
  type WidgetLayout,
} from '@ninbi/contracts'
import { screen, waitFor, within } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import { mockElementSize, resizeTo } from '@/test/element-size'
import { connectionsHandler, makeConnection } from '@/test/fixtures/connections'
import {
  makeDashboard,
  makeQueryResult,
  makeWidget,
  sidebarHandler,
} from '@/test/fixtures/dashboards'
import {
  makeUser,
  renderApp,
  sessionHandler,
  setupStatusHandler,
} from '@/test/renderApp'

let restore: (() => void) | undefined
afterEach(() => restore?.())

/** Medidas livres, de antes dos três tamanhos, já compactadas. */
const LEGACY: Record<string, WidgetLayout> = {
  a: { x: 0, y: 0, w: 4, h: 3 },
  b: { x: 4, y: 0, w: 8, h: 6 },
  c: { x: 0, y: 3, w: 3, h: 2 },
  d: { x: 0, y: 6, w: 5, h: 2 },
}

const dashboard = (edit = true) =>
  makeDashboard({
    permissions: { edit, delete: edit, share: edit },
    tabs: [
      {
        id: 't-1',
        name: 'Aba 1',
        widgets: Object.entries(LEGACY).map(([id, layout]) =>
          makeWidget({ id, title: `W${id}`, layout }),
        ),
      },
    ],
  })

function open(path: string, dto: DashboardDto = dashboard()) {
  const puts: unknown[] = []
  let runs = 0
  const run = () => {
    runs += 1
    return HttpResponse.json(makeQueryResult())
  }
  const view = renderApp(path, {
    handlers: [
      setupStatusHandler(false),
      sessionHandler(makeUser()),
      sidebarHandler(),
      connectionsHandler([makeConnection({ id: 'c-1', name: 'Vendas' })]),
      http.get('/api/dashboards/d-1', () => HttpResponse.json(dto)),
      http.post('/api/dashboards/:id/query', run),
      http.post('/api/dashboards/:id/widgets/:widgetId/run', run),
      http.put('/api/dashboards/d-1', async ({ request }) => {
        puts.push(await request.json())
        return HttpResponse.json(dto)
      }),
    ],
  })
  const saved = async () => {
    await view.user.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(puts).toHaveLength(1))
    const body = puts[0] as {
      tabs: { widgets: { id: string; layout: WidgetLayout }[] }[]
    }
    return Object.fromEntries(
      body.tabs[0].widgets.map((widget) => [widget.id, widget.layout]),
    )
  }
  return { ...view, saved, runs: () => runs }
}

const items = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>('.react-grid-item')].map(
    (item) => item.style,
  )

const sizeButton = (title: string, name: string) =>
  within(screen.getByRole('group', { name: `Tamanho de ${title}` })).getByRole(
    'button',
    { name },
  )

describe('tamanhos na página do dashboard', () => {
  it('TAM-01/TAM-03 edição mostra os três botões, sem alça e sem marcar medida livre', async () => {
    const { container } = open('/dashboards/d-1?editar=1')
    await screen.findByText('Wa')
    for (const name of ['Pequeno', 'Médio', 'Grande']) {
      expect(sizeButton('Wa', name)).toHaveAttribute('aria-pressed', 'false')
    }
    expect(sizeButton('Wc', 'Pequeno')).toHaveAttribute('aria-pressed', 'true')
    expect(container.querySelector('.react-resizable-handle')).toBeNull()
  })

  it.each([1200, 700, 390])(
    'TAM-04/TAM-19 salvar sem mexer numa grade de %i px mantém as medidas livres',
    async (width) => {
      restore = mockElementSize(width, 800)
      const view = open('/dashboards/d-1?editar=1')
      await screen.findByText('Wa')
      expect(await view.saved()).toEqual(LEGACY)
    },
  )

  it('TAM-19 alargar a grade durante a edição não grava o arranjo de celular', async () => {
    restore = mockElementSize(390, 800)
    const view = open('/dashboards/d-1?editar=1')
    await screen.findByText('Wa')
    resizeTo(1200, 800)
    expect(await view.saved()).toEqual(LEGACY)
  })

  it('TAM-19 entrar em edição a partir do tablet não grava o arranjo de tablet', async () => {
    restore = mockElementSize(700, 800)
    const view = open('/dashboards/d-1')
    await screen.findByText('Wa')
    await view.user.click(screen.getByRole('button', { name: 'Editar' }))
    expect(await view.saved()).toEqual(LEGACY)
  })

  it('TAM-17 abaixo de 560 px um por linha, em ordem, com a altura salva e sem arrasto', async () => {
    restore = mockElementSize(390, 800)
    const { container } = open('/dashboards/d-1?editar=1')
    await screen.findByText('Wa')
    expect(items(container).map((style) => style.width)).toEqual(
      Array(4).fill('390px'),
    )
    // ordem de y e x: a, b, c, d
    expect(items(container).map((style) => style.height)).toEqual([
      '272px',
      '560px',
      '176px',
      '176px',
    ])
    expect(container.querySelector('.react-draggable')).toBeNull()
    expect(container.querySelector('[aria-keyshortcuts]')).toBeNull()
    expect(sizeButton('Wa', 'Grande')).toBeInTheDocument()
  })

  it('TAM-18 de 560 a 899 px em visualização P ocupa meia linha e M a linha toda', async () => {
    restore = mockElementSize(700, 800)
    const { container } = open('/dashboards/d-1')
    await screen.findByText('Wa')
    // a e b são M; c (3x2) e d (5x2) são P
    expect(items(container).map((style) => style.width)).toEqual([
      '700px',
      '700px',
      '342px',
      '342px',
    ])
  })

  it('TAM-02/TAM-16 trocar de tamanho várias vezes marca o botão, sem sobrepor nem consultar', async () => {
    const view = open('/dashboards/d-1?editar=1')
    await screen.findByText('Wa')
    await waitFor(() => expect(view.runs()).toBeGreaterThan(0))
    const before = view.runs()
    for (const [title, name] of [
      ['Wa', 'Grande'],
      ['Wb', 'Pequeno'],
      ['Wa', 'Pequeno'],
      ['Wc', 'Grande'],
      ['Wa', 'Médio'],
    ]) {
      await view.user.click(sizeButton(title, name))
      expect(sizeButton(title, name)).toHaveAttribute('aria-pressed', 'true')
    }
    expect(view.runs()).toBe(before)
    const layouts = Object.values(await view.saved())
    for (const [i, a] of layouts.entries()) {
      expect(a.x + a.w).toBeLessThanOrEqual(12)
      for (const b of layouts.slice(i + 1)) {
        expect(
          a.x < b.x + b.w &&
            b.x < a.x + a.w &&
            a.y < b.y + b.h &&
            b.y < a.y + a.h,
        ).toBe(false)
      }
    }
  })

  it('TAM-20 as setas no título movem o widget e o foco fica nele', async () => {
    const view = open('/dashboards/d-1?editar=1')
    await screen.findByText('Wa')
    const title = screen.getByRole('button', { name: 'Wc' })
    title.focus()
    await view.user.keyboard('{ArrowRight}{ArrowRight}')
    expect(title).toHaveFocus()
    expect((await view.saved()).c).toMatchObject({ x: 2, w: 3, h: 2 })
  })

  const heading = (name: string) => screen.getByRole('heading', { name })

  it('TAM-20 o título que se move é descrito pelas setas, com um id por widget e o mesmo nome', async () => {
    restore = mockElementSize(700, 800)
    open('/dashboards/d-1?editar=1')
    await screen.findByText('Wa')
    const ids = ['Wa', 'Wb', 'Wc', 'Wd'].map((name) => {
      // nome exato: a descrição não entra no nome do botão nem no do título
      const title = screen.getByRole('button', { name })
      expect(title).toHaveAccessibleName(name)
      expect(title).toHaveAccessibleDescription(MESSAGES.widgetMoveHint)
      expect(heading(name)).toHaveAccessibleName(name)
      const id = title.getAttribute('aria-describedby') as string
      expect(document.querySelectorAll(`[id="${id}"]`)).toHaveLength(1)
      return id
    })
    expect(new Set(ids).size).toBe(4)
  })

  it.each([
    ['visualização na grade larga', '/dashboards/d-1', 1200],
    ['visualização no tablet', '/dashboards/d-1', 700],
    ['edição abaixo de 560 px', '/dashboards/d-1?editar=1', 559],
  ])('TAM-20 sem descrição das setas em %s', async (_, path, width) => {
    restore = mockElementSize(width, 800)
    const { container } = open(path)
    await screen.findByText('Wa')
    expect(screen.queryByText(MESSAGES.widgetMoveHint)).not.toBeInTheDocument()
    expect(
      container.querySelector('h3 [aria-describedby], h3[aria-describedby]'),
    ).toBeNull()
    expect(heading('Wa')).toHaveAccessibleName('Wa')
  })

  it('TAM-20 a descrição sai e volta quando a grade passa por 560 px em edição', async () => {
    restore = mockElementSize(560, 800)
    open('/dashboards/d-1?editar=1')
    await screen.findByText('Wa')
    expect(screen.getAllByText(MESSAGES.widgetMoveHint)).toHaveLength(4)
    resizeTo(559, 800)
    expect(screen.queryByText(MESSAGES.widgetMoveHint)).not.toBeInTheDocument()
    resizeTo(1200, 800)
    expect(screen.getAllByText(MESSAGES.widgetMoveHint)).toHaveLength(4)
  })

  it('TAM-21 o título arrastável não deixa o toque rolar a página', async () => {
    open('/dashboards/d-1?editar=1')
    await screen.findByText('Wa')
    expect(screen.getByRole('heading', { name: 'Wa' })).toHaveClass(
      'widget-drag-handle',
      'touch-none',
    )
  })

  it.each([
    ['/dashboards/d-1', true],
    ['/dashboards/d-1', false],
    ['/dashboards/d-1?editar=1', false],
  ])(
    'TAM-22 em %s (pode editar: %s) não há botões de tamanho nem arrasto',
    async (path, edit) => {
      const { container } = open(path, dashboard(edit))
      await screen.findByText('Wa')
      expect(
        screen.queryByRole('button', { name: /^(Pequeno|Médio|Grande)$/ }),
      ).not.toBeInTheDocument()
      expect(
        container.querySelector('.react-draggable, [aria-keyshortcuts]'),
      ).toBeNull()
    },
  )
})

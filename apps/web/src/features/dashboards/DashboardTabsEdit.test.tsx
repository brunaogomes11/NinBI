import { MESSAGES } from '@ninbi/contracts'
import { screen, waitFor, within } from '@testing-library/react'
import { HttpResponse, http, type RequestHandler } from 'msw'
import { describe, expect, it } from 'vitest'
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

function openEditing(dashboard = makeDashboard(), search = '?editar=1') {
  const handlers: RequestHandler[] = [
    setupStatusHandler(false),
    sessionHandler(makeUser()),
    sidebarHandler(),
    connectionsHandler([makeConnection({ id: 'c-1', name: 'Vendas' })]),
    http.get(`/api/dashboards/${dashboard.id}`, () =>
      HttpResponse.json(dashboard),
    ),
    http.post('/api/dashboards/:id/query', () =>
      HttpResponse.json(makeQueryResult()),
    ),
    http.post('/api/dashboards/:id/widgets/:widgetId/run', () =>
      HttpResponse.json(makeQueryResult()),
    ),
  ]
  return renderApp(`/dashboards/${dashboard.id}${search}`, { handlers })
}

type User = ReturnType<typeof openEditing>['user']

const rename = (name: string) =>
  screen.findByRole('button', { name: `Renomear aba ${name}` })
const remove = (name: string) =>
  screen.findByRole('button', { name: `Excluir aba ${name}` })
const nameField = () => screen.getByRole('textbox', { name: 'Nome da aba' })
const tab = (name: string) => screen.getByRole('tab', { name })

function threeTabs() {
  return makeDashboard({
    tabs: [
      { id: 't-1', name: 'Vendas', widgets: [makeWidget({ id: 'w-1' })] },
      { id: 't-2', name: 'Estoque', widgets: [] },
      { id: 't-3', name: 'Metas', widgets: [] },
    ],
  })
}

async function startRenaming(user: User, name: string) {
  await user.click(await rename(name))
  return nameField()
}

describe('DashboardTabsBar em edição', () => {
  it('TAB-03 ABA-13 Nova aba adiciona Aba N, a ativa e abre o nome em edição', async () => {
    const { user } = openEditing()

    await user.click(await screen.findByRole('button', { name: 'Nova aba' }))

    expect(nameField()).toHaveValue('Aba 2')
    expect(nameField()).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(tab('Aba 2')).toHaveAttribute('aria-selected', 'true')
    expect(tab('Aba 1')).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByText(MESSAGES.tabEmpty)).toBeInTheDocument()
  })

  it('ABA-04 ABA-05 só a aba ativa mostra lápis e lixeira, sem menu', async () => {
    const { user } = openEditing(threeTabs())

    expect(await rename('Vendas')).toBeInTheDocument()
    expect(await remove('Vendas')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Renomear aba Estoque' }),
    ).toBeNull()
    expect(screen.queryByRole('button', { name: /Menu da aba/ })).toBeNull()

    await user.click(tab('Estoque'))

    expect(await rename('Estoque')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Excluir aba Vendas' }),
    ).toBeNull()
  })

  it('TAB-04 ABA-07 ABA-09 renomear a aba mostra o novo nome', async () => {
    const { user } = openEditing()
    const field = await startRenaming(user, 'Aba 1')

    await user.clear(field)
    await user.keyboard('{Enter}')
    expect(screen.getByRole('alert')).toHaveTextContent(MESSAGES.nameRequired)
    expect(field).toHaveAttribute('aria-invalid', 'true')

    await user.type(field, 'x'.repeat(41))
    await user.click(screen.getByRole('button', { name: 'Confirmar nome' }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      MESSAGES.shortNameTooLong,
    )

    await user.clear(field)
    await user.type(field, 'Vendas')
    await user.click(screen.getByRole('button', { name: 'Confirmar nome' }))

    expect(tab('Vendas')).toHaveFocus()
    expect(screen.queryByRole('tab', { name: 'Aba 1' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('ABA-06 duplo clique e F2 abrem o nome em edição', async () => {
    const { user } = openEditing(threeTabs())
    await rename('Vendas')

    await user.dblClick(tab('Estoque'))
    expect(nameField()).toHaveValue('Estoque')
    await user.keyboard('{Escape}')

    await user.keyboard('{F2}')
    expect(nameField()).toHaveValue('Estoque')
  })

  it('ABA-08 Esc e Cancelar voltam ao nome anterior e devolvem o foco à aba', async () => {
    const { user } = openEditing()

    await user.type(await startRenaming(user, 'Aba 1'), 'Outro')
    await user.keyboard('{Escape}')
    expect(tab('Aba 1')).toHaveFocus()

    await user.type(await startRenaming(user, 'Aba 1'), 'Outro')
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(tab('Aba 1')).toHaveFocus()
  })

  it('ABA-07 ABA-09 tirar o foco grava o nome válido e desfaz o vazio', async () => {
    const { user } = openEditing(threeTabs())

    await startRenaming(user, 'Vendas')
    await user.keyboard('Receita')
    await user.click(tab('Estoque'))
    expect(tab('Receita')).toBeInTheDocument()
    expect(tab('Estoque')).toHaveAttribute('aria-selected', 'true')

    await user.clear(await startRenaming(user, 'Estoque'))
    await user.click(tab('Metas'))
    expect(tab('Estoque')).toBeInTheDocument()
  })

  it('ABA-07 sair pelo teclado, passando por Confirmar e Cancelar, grava o nome', async () => {
    const { user } = openEditing(threeTabs())
    await startRenaming(user, 'Vendas')
    await user.keyboard('Receita')

    await user.tab()
    expect(screen.getByRole('button', { name: 'Confirmar nome' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus()
    expect(nameField()).toHaveValue('Receita')
    await user.tab()

    expect(tab('Receita')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'Nome da aba' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Nova aba' })).toHaveFocus()
  })

  it('ABA-08 Cancelar pelo teclado desiste do nome', async () => {
    const { user } = openEditing()
    await startRenaming(user, 'Aba 1')
    await user.keyboard('Outro')
    await user.tab()
    await user.tab()
    await user.keyboard('{Enter}')

    expect(tab('Aba 1')).toHaveFocus()
  })

  it.each(['Estoque', 'Nova aba'])(
    'ABA-07 o campo só fecha depois do clique, que chega em %s',
    async (target) => {
      const { user } = openEditing(threeTabs())
      await startRenaming(user, 'Vendas')
      await user.keyboard('Receita')
      const element =
        target === 'Nova aba'
          ? screen.getByRole('button', { name: target })
          : tab(target)

      // Se o campo saísse aqui, a barra encolheria e o alvo sairia de baixo do cursor.
      await user.pointer({ keys: '[MouseLeft>]', target: element })
      expect(screen.getByDisplayValue('Receita')).toBeInTheDocument()
      await user.pointer({ keys: '[/MouseLeft]', target: element })

      expect(
        await screen.findByRole('tab', { name: 'Receita' }),
      ).toHaveAttribute('aria-selected', 'false')
      if (target === 'Nova aba') {
        await new Promise((resolve) => setTimeout(resolve, 20))
        expect(nameField()).toHaveValue('Aba 4')
      } else {
        expect(tab(target)).toHaveAttribute('aria-selected', 'true')
      }
    },
  )

  it('TAB-05 ABA-10 Excluir aba com widgets pede confirmação com o nome e o número de widgets', async () => {
    const dashboard = makeDashboard({
      tabs: [
        {
          id: 't-1',
          name: 'Vendas',
          widgets: [
            makeWidget({ id: 'w-1' }),
            makeWidget({ id: 'w-2' }),
            makeWidget({ id: 'w-3' }),
          ],
        },
        { id: 't-2', name: 'Estoque', widgets: [] },
      ],
    })
    const { user } = openEditing(dashboard)
    await user.click(await remove('Vendas'))

    const dialog = await screen.findByRole('alertdialog')
    expect(
      within(dialog).getByText('Excluir a aba Vendas e seus 3 widgets?'),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Excluir' }))

    await waitFor(() =>
      expect(screen.queryByRole('tab', { name: 'Vendas' })).toBeNull(),
    )
    expect(screen.getByRole('tab', { name: 'Estoque' })).toBeInTheDocument()
  })

  it('ABA-10 ABA-12 aba vazia sai direto; fica ativa a seguinte ou, na última, a anterior', async () => {
    const { user } = openEditing(threeTabs())
    await rename('Vendas')

    await user.click(tab('Estoque'))
    await user.keyboard('{Delete}')
    expect(screen.queryByRole('tab', { name: 'Estoque' })).toBeNull()
    expect(tab('Metas')).toHaveAttribute('aria-selected', 'true')
    expect(tab('Metas')).toHaveFocus()

    await user.click(await remove('Metas'))
    expect(tab('Vendas')).toHaveAttribute('aria-selected', 'true')
  })

  it('TAB-06 ABA-11 Excluir aba fica desabilitado com uma aba só', async () => {
    const { user } = openEditing()
    const button = await remove('Aba 1')

    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toHaveAttribute('title', MESSAGES.tabLast)
    await user.click(button)
    expect(tab('Aba 1')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('ABA-17 setas, Home e End mudam de aba; só a ativa entra na ordem do Tab', async () => {
    const { user } = openEditing(threeTabs())
    await rename('Vendas')
    await user.click(tab('Vendas'))

    await user.keyboard('{ArrowRight}')
    expect(tab('Estoque')).toHaveFocus()
    expect(tab('Estoque')).toHaveAttribute('tabindex', '0')
    expect(tab('Vendas')).toHaveAttribute('tabindex', '-1')
    await user.keyboard('{End}')
    expect(tab('Metas')).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(tab('Vendas')).toHaveFocus()
    await user.keyboard('{ArrowLeft}{Home}')
    expect(tab('Vendas')).toHaveAttribute('aria-selected', 'true')
  })
})

describe('DashboardTabsBar em visualização', () => {
  it('ABA-15 Editar abas entra em edição na aba em que o usuário estava', async () => {
    const { user } = openEditing(threeTabs(), '')
    await user.click(await screen.findByRole('tab', { name: 'Metas' }))
    expect(screen.queryByRole('button', { name: 'Nova aba' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Editar abas' }))

    expect(await rename('Metas')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar abas' })).toBeNull()
  })

  it('ABA-16 quem não pode editar só vê os nomes', async () => {
    const { user } = openEditing(
      {
        ...threeTabs(),
        permissions: { edit: false, delete: false, share: false },
      },
      '',
    )
    await user.dblClick(await screen.findByRole('tab', { name: 'Vendas' }))
    await user.keyboard('{F2}')

    expect(screen.queryByRole('button', { name: /abas?( |$)/ })).toBeNull()
    expect(screen.queryByRole('textbox', { name: 'Nome da aba' })).toBeNull()
  })
})

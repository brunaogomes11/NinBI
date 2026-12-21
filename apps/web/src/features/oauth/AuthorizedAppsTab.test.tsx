import type { AuthorizedAppDto, Role } from '@ninbi/contracts'
import { screen, waitFor, within } from '@testing-library/react'
import { HttpResponse, http, type RequestHandler } from 'msw'
import { describe, expect, it } from 'vitest'
import { connectionsHandler } from '@/test/fixtures/connections'
import {
  makeUser,
  renderApp,
  sessionHandler,
  setupStatusHandler,
} from '@/test/renderApp'

function app(overrides: Partial<AuthorizedAppDto> = {}): AuthorizedAppDto {
  return {
    id: 'g-1',
    clientId: 'c-1',
    clientName: 'Claude Code',
    userId: 'user-ana',
    userName: 'Ana Souza',
    createdAt: '2026-12-20T10:00:00.000Z',
    lastUsedAt: null,
    ...overrides,
  }
}

function openTab(
  role: Role,
  handlers: RequestHandler[] = [],
) {
  return renderApp('/configuracoes/aplicativos', {
    handlers: [
      setupStatusHandler(false),
      sessionHandler(makeUser({ role })),
      connectionsHandler(),
      ...handlers,
    ],
  })
}

describe('AuthorizedAppsTab', () => {
  it('MCPS-08 mostra o endereço do MCP e o estado vazio com a instrução', async () => {
    openTab('VIEWER')
    expect(
      await screen.findByLabelText('Endereço do servidor MCP'),
    ).toHaveValue('https://bi.teste/mcp')
    expect(
      screen.getByText(
        'No Claude Code: claude mcp add --transport http ninbi https://bi.teste/mcp',
      ),
    ).toBeInTheDocument()
    expect(
      await screen.findByText(/Nenhum aplicativo autorizado/),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText('Todos os usuários')).not.toBeInTheDocument()
  })

  it('MCPS-08 sem NINBI_PUBLIC_URL avisa que o MCP está desligado', async () => {
    openTab('EDITOR', [
      http.get('/api/oauth/mcp-info', () =>
        HttpResponse.json({ enabled: false, url: null }),
      ),
    ])
    expect(
      await screen.findByText(/servidor MCP está desligado/),
    ).toHaveTextContent('NINBI_PUBLIC_URL')
  })

  it('MCPS-08 o Editor vê e revoga os seus com confirmação', async () => {
    let apps = [
      app(),
      app({
        id: 'g-2',
        clientName: 'Cursor',
        lastUsedAt: '2026-12-21T09:30:00.000Z',
      }),
    ]
    const deleted: string[] = []
    const { user } = openTab('EDITOR', [
      http.get('/api/oauth/grants', () => HttpResponse.json(apps)),
      http.delete('/api/oauth/grants/:id', ({ params }) => {
        deleted.push(params.id as string)
        apps = apps.filter((item) => item.id !== params.id)
        return new HttpResponse(null, { status: 204 })
      }),
    ])

    const row = (await screen.findByText('Cursor')).closest('tr') as HTMLElement
    expect(within(row).queryByText('Nunca')).not.toBeInTheDocument()
    const claudeRow = screen
      .getByText('Claude Code')
      .closest('tr') as HTMLElement
    expect(within(claudeRow).getByText('Nunca')).toBeInTheDocument()
    expect(
      screen.queryByRole('columnheader', { name: 'Usuário' }),
    ).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Revogar Cursor' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Revogar Cursor?')
    await user.click(within(dialog).getByRole('button', { name: 'Revogar' }))

    await waitFor(() =>
      expect(screen.queryByText('Cursor')).not.toBeInTheDocument(),
    )
    expect(deleted).toEqual(['g-2'])
    expect(screen.getByText('Claude Code')).toBeInTheDocument()
  })

  it('MCPS-08 o Admin alterna para os aplicativos de todos os usuários', async () => {
    const requested: string[] = []
    const { user } = openTab('ADMIN', [
      http.get('/api/oauth/grants', ({ request }) => {
        const all = new URL(request.url).searchParams.get('all') === '1'
        requested.push(all ? 'all' : 'mine')
        return HttpResponse.json(
          all
            ? [
                app(),
                app({
                  id: 'g-9',
                  userId: 'u-9',
                  userName: 'Bruno Lima',
                  clientName: 'Cursor',
                }),
              ]
            : [app()],
        )
      }),
    ])
    await screen.findByText('Claude Code')
    expect(screen.queryByText('Bruno Lima')).not.toBeInTheDocument()

    await user.click(screen.getByLabelText('Todos os usuários'))

    expect(await screen.findByText('Bruno Lima')).toBeInTheDocument()
    expect(
      screen.getByRole('columnheader', { name: 'Usuário' }),
    ).toBeInTheDocument()
    expect(requested).toEqual(['mine', 'all'])
  })
})

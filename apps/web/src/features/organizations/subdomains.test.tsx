import { MESSAGES, ORGANIZATION_HEADER } from '@ninbi/contracts'
import { screen, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { address } from '@/lib/address'
import { shareStorageAcross } from '@/lib/shared-storage'
import {
  makeOrganization,
  makeUser,
  noSessionHandler,
  renderApp,
  sessionHandler,
} from '@/test/renderApp'
import { LAST_ORGANIZATION_KEY } from './last-organization'

const SITE = 'https://bi.teste'
const AURORA = makeOrganization()
const BOREAL = makeOrganization({
  id: 'org-boreal',
  name: 'Boreal',
  slug: 'boreal',
})

let opened: string[]
beforeEach(() => {
  opened = []
  vi.spyOn(address, 'open').mockImplementation((url) => opened.push(url))
  vi.spyOn(address, 'replace').mockImplementation((url) => opened.push(url))
})
afterEach(() => {
  vi.restoreAllMocks()
  shareStorageAcross(undefined)
})

/** Abre `path` em `host`, com uma pessoa em duas organizações. */
function openAt(host: string, path: string, organizations = [AURORA, BOREAL]) {
  vi.spyOn(address, 'host').mockReturnValue(host)
  const seen: (string | null)[] = []
  const view = renderApp(path, {
    handlers: [
      sessionHandler(makeUser({ organizations, siteUrl: SITE })),
      http.get('/api/sidebar', ({ request }) => {
        seen.push(request.headers.get(ORGANIZATION_HEADER))
        return HttpResponse.json({ items: [], shared: [] })
      }),
      http.get('/api/connections', () => HttpResponse.json([])),
      http.post('/api/organizations', () =>
        HttpResponse.json(
          makeOrganization({ id: 'org-nova', name: 'Nova', slug: 'nova' }),
          { status: 201 },
        ),
      ),
    ],
  })
  return { ...view, seen }
}

describe('organização no subdomínio', () => {
  it('SUB-01 o subdomínio abre a organização dele, com caminhos curtos', async () => {
    const { seen, router } = openAt('boreal.bi.teste', '/')
    expect(
      await screen.findByRole('button', { name: 'Organização Boreal, Admin' }),
    ).toBeVisible()
    await waitFor(() => expect(seen).toEqual(['org-boreal']))
    expect(router.state.location.pathname).toBe('/')
    expect(screen.getByRole('link', { name: 'Configurações' })).toHaveAttribute(
      'href',
      '/configuracoes',
    )
    expect(opened).toEqual([])
  })

  it('SUB-02 o seletor leva ao subdomínio da outra, e criar abre o da nova', async () => {
    const { user } = openAt('boreal.bi.teste', '/')
    await user.click(
      await screen.findByRole('button', { name: /^Organização/ }),
    )
    expect(
      screen.getByRole('menuitem', { name: 'Loja Aurora' }),
    ).toHaveAttribute('href', 'https://loja-aurora.bi.teste')
    await user.click(screen.getByRole('menuitem', { name: 'Nova organização' }))
    await user.type(await screen.findByLabelText('Nome'), 'Nova')
    await user.click(screen.getByRole('button', { name: 'Criar' }))
    await waitFor(() => expect(opened).toEqual(['https://nova.bi.teste']))
  })

  it.each([
    ['/', ''],
    ['/dashboards/d1?filtro=1', '/dashboards/d1?filtro=1'],
    ['/configuracoes/membros', '/configuracoes/membros'],
  ])(
    'SUB-03 no endereço principal, %s abre na última organização usada',
    async (path, expected) => {
      localStorage.setItem(LAST_ORGANIZATION_KEY, BOREAL.id)
      openAt('bi.teste', path)
      await waitFor(() =>
        expect(opened).toEqual([`https://boreal.bi.teste${expected}`]),
      )
    },
  )

  it.each(['bi.teste', 'boreal.bi.teste'])(
    'SUB-03 em %s, o endereço com /o/ leva ao subdomínio',
    async (host) => {
      const { seen } = openAt(host, '/o/loja-aurora/dashboards/d1?a=1')
      await waitFor(() =>
        expect(opened).toEqual([
          'https://loja-aurora.bi.teste/dashboards/d1?a=1',
        ]),
      )
      expect(seen).toEqual([])
    },
  )

  it('SUB-03 o slug escapado na URL leva à mesma página', async () => {
    openAt('bi.teste', '/o/%6coja-aurora/configuracoes/membros')
    await waitFor(() =>
      expect(opened).toEqual([
        'https://loja-aurora.bi.teste/configuracoes/membros',
      ]),
    )
  })

  it('SUB-02 o tema escolhido no endereço principal segue para o subdomínio', async () => {
    localStorage.setItem('ninbi-theme', 'light')
    const cookie = vi.spyOn(document, 'cookie', 'set')
    openAt('bi.teste', '/')
    await waitFor(() => expect(opened).toHaveLength(1))
    expect(cookie).toHaveBeenCalledWith(
      expect.stringContaining('ninbi-theme=light; Domain=bi.teste;'),
    )
  })

  it('SUB-04 o subdomínio de que a pessoa não participa mostra que não existe', async () => {
    const { seen } = openAt('alheia.bi.teste', '/')
    expect(await screen.findByText(MESSAGES.organizationNotFound)).toBeVisible()
    expect(
      screen.getByRole('link', { name: 'Ir para a página inicial' }),
    ).toHaveAttribute('href', SITE)
    expect(seen).toEqual([])
    expect(opened).toEqual([])
  })

  it('SUB-02 sem sessão, o login abre no próprio subdomínio e guarda a página', async () => {
    vi.spyOn(address, 'host').mockReturnValue('boreal.bi.teste')
    const { router } = renderApp('/dashboards/d1', {
      handlers: [noSessionHandler()],
    })
    await screen.findByRole('button', { name: 'Entrar' })
    expect(router.state.location.search).toBe('?voltar=%2Fdashboards%2Fd1')
    expect(opened).toEqual([])
  })
})

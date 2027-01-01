import { MESSAGES, type PlatformOrganizationDto } from '@ninbi/contracts'
import { screen, waitFor, within } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { address } from '@/lib/address'
import { shareStorageAcross } from '@/lib/shared-storage'
import { makeUser, renderApp, sessionHandler } from '@/test/renderApp'

const PATH = '/api/platform/organizations'

function row(
  overrides: Partial<PlatformOrganizationDto> = {},
): PlatformOrganizationDto {
  return {
    id: 'org-1',
    name: 'Loja Aurora',
    slug: 'loja-aurora',
    createdAt: '2026-12-01T12:00:00.000Z',
    members: 3,
    connections: 2,
    dashboards: 14,
    ...overrides,
  }
}

const WAITING = row({
  id: 'org-2',
  name: 'Padaria',
  slug: 'padaria',
  members: 0,
  firstAdmin: { email: 'joao@x.com', expiresAt: '2000-01-01T00:00:00.000Z' },
})

afterEach(() => {
  vi.restoreAllMocks()
  shareStorageAcross(undefined)
})

function openPanel(
  rows: PlatformOrganizationDto[] = [row()],
  session = makeUser({ platformAdmin: true, organizations: [] }),
  path = '/plataforma',
) {
  const calls: { method: string; path: string; body: unknown }[] = []
  const record =
    (status: number, body: object | null, effect?: () => void) =>
    async ({ request }: { request: Request }) => {
      calls.push({
        method: request.method,
        path: new URL(request.url).pathname,
        body: await request.json().catch(() => null),
      })
      effect?.()
      return body
        ? HttpResponse.json(body, { status })
        : new HttpResponse(null, { status })
    }
  let current = rows
  const view = renderApp(path, {
    handlers: [
      sessionHandler(session),
      http.get(PATH, () => HttpResponse.json(current)),
      http.post(PATH, record(201, { emailSent: true })),
      http.post(`${PATH}/:id/first-admin`, record(200, { emailSent: false })),
      http.post(
        `${PATH}/:id/suspension`,
        record(204, null, () => {
          current = [row({ blocked: { reason: 'SUSPENDED' } })]
        }),
      ),
      http.delete(
        `${PATH}/:id/suspension`,
        record(204, null, () => {
          current = [row()]
        }),
      ),
    ],
  })
  return { ...view, calls }
}

describe('painel do operador', () => {
  it('PLAT-01 mostra contagens e situação de cada organização', async () => {
    openPanel([
      row(),
      WAITING,
      row({
        id: 'org-3',
        name: 'Clínica',
        blocked: { reason: 'DELETING', deletesAt: '2027-01-08T12:00:00.000Z' },
      }),
    ])
    const aurora = await screen.findByRole('row', { name: /Loja Aurora/ })
    for (const text of ['/o/loja-aurora', '3', '2', '14', 'Ativa']) {
      expect(within(aurora).getByText(text)).toBeVisible()
    }
    const padaria = screen.getByRole('row', { name: /Padaria/ })
    expect(within(padaria).getByText('Aguardando Admin')).toBeVisible()
    expect(within(padaria).getByText('joao@x.com, vencido')).toBeVisible()
    expect(screen.getByText('Exclusão em 08/01/2027')).toBeVisible()
  })

  it('PLAT-01 quem não é operador vê que a página não existe', async () => {
    openPanel([], makeUser())
    expect(
      await screen.findByRole('heading', { name: MESSAGES.platformNotFound }),
    ).toBeVisible()
  })

  it('PLAT-01 quem só opera a plataforma cai no painel ao entrar', async () => {
    const { router } = openPanel([row()], undefined, '/')
    expect(
      await screen.findByRole('heading', { name: 'Plataforma' }),
    ).toBeVisible()
    expect(router.state.location.pathname).toBe('/plataforma')
  })

  it('PLAT-01 com subdomínios, o painel abre em admin. e o endereço antigo leva a ele', async () => {
    const session = makeUser({
      platformAdmin: true,
      siteUrl: 'https://bi.teste',
    })
    const replace = vi.spyOn(address, 'replace').mockImplementation(() => {})
    const host = vi.spyOn(address, 'host').mockReturnValue('bi.teste')
    const first = openPanel([row()], session)
    await waitFor(() =>
      expect(replace).toHaveBeenCalledWith('https://admin.bi.teste'),
    )
    first.unmount()
    host.mockReturnValue('admin.bi.teste')
    openPanel([row()], session, '/')
    expect(await screen.findByText('loja-aurora.bi.teste')).toBeVisible()
  })

  it('PLAT-04 cria o tenant; o endereço segue o nome até ser editado', async () => {
    const { user, calls } = openPanel()
    await user.click(
      await screen.findByRole('button', { name: 'Nova organização' }),
    )
    const slug = screen.getByLabelText('Endereço')
    await user.type(screen.getByLabelText('Nome'), 'Café São João')
    expect(slug).toHaveValue('cafe-sao-joao')
    await user.clear(slug)
    await user.type(slug, 'admin')
    await user.type(
      screen.getByLabelText('E-mail do primeiro Admin'),
      'joao@x.com',
    )
    await user.click(screen.getByRole('button', { name: 'Criar e convidar' }))
    expect(await screen.findByText(MESSAGES.slugReserved)).toBeVisible()
    expect(calls).toEqual([])
    await user.clear(slug)
    await user.type(slug, 'cafe')
    await user.click(screen.getByRole('button', { name: 'Criar e convidar' }))
    expect(
      await screen.findByText(MESSAGES.platformTenantCreated),
    ).toBeVisible()
    expect(calls).toEqual([
      {
        method: 'POST',
        path: PATH,
        body: {
          name: 'Café São João',
          slug: 'cafe',
          adminEmail: 'joao@x.com',
        },
      },
    ])
  })

  it('PLAT-05 reenvia o convite, com outro e-mail se preciso, e avisa se ele não saiu', async () => {
    const { user, calls } = openPanel([WAITING])
    await user.click(
      await screen.findByRole('button', {
        name: 'Reenviar convite de Padaria',
      }),
    )
    const email = screen.getByLabelText('E-mail')
    expect(email).toHaveValue('joao@x.com')
    await user.clear(email)
    await user.type(email, 'maria@x.com')
    await user.click(screen.getByRole('button', { name: 'Enviar convite' }))
    expect(
      await screen.findByText(MESSAGES.platformInvitationFailed),
    ).toBeVisible()
    expect(calls[0]).toMatchObject({
      path: `${PATH}/org-2/first-admin`,
      body: { email: 'maria@x.com' },
    })
  })

  it('PLAT-02 suspende com confirmação e reativa', async () => {
    const { user, calls } = openPanel()
    await user.click(
      await screen.findByRole('button', { name: 'Suspender Loja Aurora' }),
    )
    expect(calls).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Suspender' }))
    await user.click(
      await screen.findByRole('button', { name: 'Reativar Loja Aurora' }),
    )
    expect(await screen.findByText('Ativa')).toBeVisible()
    expect(calls.map((call) => call.method)).toEqual(['POST', 'DELETE'])
  })
})

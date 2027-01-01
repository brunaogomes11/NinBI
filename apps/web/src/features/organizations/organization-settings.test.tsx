import {
  MESSAGES,
  type OrganizationDto,
  type SessionUserDto,
} from '@ninbi/contracts'
import { screen, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { describe, expect, it } from 'vitest'
import { HOME, makeOrganization, makeUser, renderApp } from '@/test/renderApp'

const DELETING: OrganizationDto['blocked'] = {
  reason: 'DELETING',
  deletesAt: '2027-01-08T12:00:00.000Z',
}

/** A sessão é relida do que o "servidor" tem; `change` simula o que ele gravou. */
function openApp(
  path: string,
  organizations: OrganizationDto[],
  person: Partial<SessionUserDto> = {},
) {
  let session: SessionUserDto = makeUser({ organizations, ...person })
  const change = (overrides: Partial<OrganizationDto>) => {
    const [first, ...others] = session.organizations
    session = {
      ...session,
      organizations: [makeOrganization({ ...first, ...overrides }), ...others],
    }
  }
  const calls: string[] = []
  const view = renderApp(path, {
    handlers: [
      http.get('/api/auth/me', () => HttpResponse.json(session)),
      http.get('/api/sidebar', () =>
        HttpResponse.json({ items: [], shared: [] }),
      ),
      http.get('/api/connections', () => HttpResponse.json([])),
      http.patch('/api/organization', async ({ request }) => {
        change((await request.json()) as { name: string })
        return new HttpResponse(null, { status: 204 })
      }),
      http.post('/api/organization/deletion', async ({ request }) => {
        calls.push(((await request.json()) as { name: string }).name)
        change({ blocked: DELETING })
        return new HttpResponse(null, { status: 204 })
      }),
      http.delete('/api/organizations/:id/deletion', ({ params }) => {
        calls.push(`cancelar ${params.id}`)
        change({ blocked: undefined })
        return new HttpResponse(null, { status: 204 })
      }),
    ],
  })
  return { ...view, calls, change }
}

describe('aba Organização', () => {
  it('CONF-01 o nome novo aparece no menu, e o endereço fica', async () => {
    const { user, router } = openApp(`${HOME}/configuracoes/organizacao`, [
      makeOrganization(),
    ])
    const name = await screen.findByLabelText('Nome da organização')
    await user.clear(name)
    await user.type(name, 'Aurora Modas')
    await user.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(
      await screen.findByRole('button', {
        name: 'Organização Aurora Modas, Admin',
      }),
    ).toBeVisible()
    expect(router.state.location.pathname).toBe(
      `${HOME}/configuracoes/organizacao`,
    )
  })

  it('CONF-01 só o Admin tem a aba', async () => {
    openApp(`${HOME}/configuracoes/organizacao`, [
      makeOrganization({ role: 'EDITOR' }),
    ])
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: /^Organização/ }),
      ).toBeVisible(),
    )
    expect(screen.queryByLabelText('Nome da organização')).toBeNull()
  })

  it('CONF-02 excluir pede o nome, fecha na hora, e o Admin cancela', async () => {
    const { user, calls } = openApp(`${HOME}/configuracoes/organizacao`, [
      makeOrganization(),
    ])
    await user.click(
      await screen.findByRole('button', { name: 'Excluir organização' }),
    )
    const dialog = await screen.findByRole('dialog')
    const confirm = screen.getByRole('button', { name: 'Excluir organização' })
    expect(dialog).toContainElement(confirm)
    const input = screen.getByLabelText(/Digite o nome/)
    await user.type(input, 'Loja')
    expect(confirm).toBeDisabled()
    await user.type(input, ' Aurora')
    await user.click(confirm)
    expect(
      await screen.findByRole('heading', { name: 'Organização em exclusão' }),
    ).toBeVisible()
    expect(screen.getByText(/apagado em 08\/01\/2027/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Cancelar exclusão' }))
    expect(await screen.findByLabelText('Nome da organização')).toBeVisible()
    expect(calls).toEqual(['Loja Aurora', 'cancelar org-aurora'])
  })
})

describe('organização fechada', () => {
  it('PLAT-02 mostra a suspensão e oferece as outras organizações', async () => {
    openApp(HOME, [
      makeOrganization({ blocked: { reason: 'SUSPENDED' } }),
      makeOrganization({ id: 'org-b', name: 'Boreal', slug: 'boreal' }),
    ])
    expect(
      await screen.findByRole('heading', { name: 'Organização suspensa' }),
    ).toBeVisible()
    expect(screen.getByRole('link', { name: 'Abrir Boreal' })).toHaveAttribute(
      'href',
      '/o/boreal',
    )
    expect(
      screen.queryByRole('button', { name: 'Cancelar exclusão' }),
    ).toBeNull()
  })

  it('PLAT-02 o operador com a própria organização suspensa chega ao painel', async () => {
    const closed = makeOrganization({ blocked: { reason: 'SUSPENDED' } })
    const first = openApp(HOME, [closed])
    await screen.findByRole('heading', { name: 'Organização suspensa' })
    const link = { name: 'Abrir a plataforma' }
    expect(screen.queryByRole('link', link)).toBeNull()
    first.unmount()
    openApp(HOME, [closed], { platformAdmin: true })
    expect(await screen.findByRole('link', link)).toHaveAttribute(
      'href',
      '/plataforma',
    )
  })

  it('CONF-02 quem não é Admin não cancela a exclusão', async () => {
    openApp(HOME, [makeOrganization({ role: 'EDITOR', blocked: DELETING })])
    await screen.findByRole('heading', { name: 'Organização em exclusão' })
    expect(
      screen.queryByRole('button', { name: 'Cancelar exclusão' }),
    ).toBeNull()
  })

  it('PLAT-02 quem está com a organização aberta descobre no próximo pedido', async () => {
    const view = openApp(`${HOME}/configuracoes/conexoes`, [makeOrganization()])
    await screen.findByRole('button', { name: /^Organização/ })
    view.change({ blocked: { reason: 'SUSPENDED' } })
    const { server } = await import('@/test/server')
    server.use(
      http.get('/api/dashboards', () =>
        HttpResponse.json(
          {
            code: 'ORGANIZATION_BLOCKED',
            message: MESSAGES.organizationSuspended,
          },
          { status: 403 },
        ),
      ),
    )
    await view.user.click(screen.getByRole('tab', { name: 'Dashboards' }))
    expect(
      await screen.findByRole('heading', { name: 'Organização suspensa' }),
    ).toBeVisible()
  })
})

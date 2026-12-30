import type { SidebarDto } from '@ninbi/contracts'
import { afterEach, describe, expect, it } from 'vitest'
import { CryptoService } from '../../src/crypto/crypto.service'
import { createConnection, createDashboard } from '../factories'
import { createTestApp } from '../harness'
import { signInAs } from '../support/sign-in'

let close: (() => Promise<void>) | undefined

afterEach(async () => {
  await close?.()
  close = undefined
})

const GROUP_ID = '00000000-0000-4000-8000-0000000000a1'

async function setup() {
  const t = await createTestApp()
  close = t.close
  const connection = await createConnection(t.db, t.app.get(CryptoService))
  const owner = await signInAs(t.app, t.db, 'EDITOR', 'dona@x.com')
  const dashboard = await createDashboard(t.db, {
    ownerId: owner.user.id,
    connectionId: connection.id,
    name: 'Vendas',
  })
  return { ...t, owner, dashboard, url: `/api/dashboards/${dashboard.id}/icon` }
}

type Agent = Awaited<ReturnType<typeof signInAs>>['agent']

async function sidebarOf(agent: Agent): Promise<SidebarDto> {
  return (await agent.get('/api/sidebar')).body
}

describe('ícone do dashboard', () => {
  it('MENU-05 MENU-10 o dono troca e todos que veem recebem o mesmo, sem mudar a versão', async () => {
    const t = await setup()
    const viewer = await signInAs(t.app, t.db, 'VIEWER')
    t.shares.grant(viewer.user.id, t.dashboard.id, 'view')

    expect(
      (await t.owner.agent.put(t.url).send({ icon: 'store' })).status,
    ).toBe(204)

    expect((await sidebarOf(t.owner.agent)).items[0]).toMatchObject({
      icon: 'store',
      canChangeIcon: true,
    })
    expect((await sidebarOf(viewer.agent)).shared[0]).toMatchObject({
      icon: 'store',
      canChangeIcon: false,
    })
    const opened = await viewer.agent.get(`/api/dashboards/${t.dashboard.id}`)
    expect(opened.body).toMatchObject({ icon: 'store', version: 1 })
  })

  it('MENU-07 MENU-09 o Admin troca o de outra pessoa e pode voltar às iniciais', async () => {
    const t = await setup()
    const admin = await signInAs(t.app, t.db, 'ADMIN', 'admin@x.com')
    await admin.agent.put(t.url).send({ icon: 'truck' })
    expect((await sidebarOf(t.owner.agent)).items[0]).toMatchObject({
      icon: 'truck',
    })

    expect((await admin.agent.put(t.url).send({ icon: null })).status).toBe(204)
    expect((await sidebarOf(t.owner.agent)).items[0]).toMatchObject({
      icon: null,
    })
  })

  it('MENU-09 quem só edita recebe 403 e quem não vê recebe 404', async () => {
    const t = await setup()
    const editor = await signInAs(t.app, t.db, 'EDITOR', 'edita@x.com')
    const stranger = await signInAs(t.app, t.db, 'EDITOR', 'fora@x.com')
    t.shares.grant(editor.user.id, t.dashboard.id, 'edit')

    expect((await editor.agent.put(t.url).send({ icon: 'store' })).status).toBe(
      403,
    )
    expect(
      (await stranger.agent.put(t.url).send({ icon: 'store' })).status,
    ).toBe(404)
    expect((await sidebarOf(t.owner.agent)).items[0]).toMatchObject({
      icon: null,
    })
  })

  it('MENU-13 ícone fora da lista responde 400 no dashboard e no grupo', async () => {
    const t = await setup()
    expect(
      (await t.owner.agent.put(t.url).send({ icon: 'skull' })).status,
    ).toBe(400)
    const group = {
      type: 'group',
      id: GROUP_ID,
      name: 'G',
      icon: 'skull',
      items: [],
    }
    expect(
      (await t.owner.agent.put('/api/sidebar').send({ items: [group] })).status,
    ).toBe(400)
  })

  it('MENU-10 MENU-12 MENU-25 o ícone do grupo é de quem o escolheu e o do dashboard segue dentro dele', async () => {
    const t = await setup()
    await t.owner.agent.put(t.url).send({ icon: 'store' })
    const items = [{ type: 'dashboard', id: t.dashboard.id }]
    const group = { type: 'group', id: GROUP_ID, name: 'G', items }

    await t.owner.agent.put('/api/sidebar').send({ items: [group] })
    expect((await sidebarOf(t.owner.agent)).items[0]).toMatchObject({
      icon: null,
      items: [{ icon: 'store' }],
    })

    await t.owner.agent
      .put('/api/sidebar')
      .send({ items: [{ ...group, icon: 'target' }] })
    expect((await sidebarOf(t.owner.agent)).items[0]).toMatchObject({
      icon: 'target',
      items: [{ icon: 'store' }],
    })
  })
})

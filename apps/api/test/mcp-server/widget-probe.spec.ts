import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CryptoService } from '../../src/crypto/crypto.service'
import {
  PROBE_BUDGET_MS,
  WidgetProbeService,
} from '../../src/mcp-server/widget-probe.service'
import { createConnection, createUser } from '../factories'
import { createTestApp } from '../harness'

describe('sondagem dos widgets', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  beforeAll(async () => {
    ctx = await createTestApp({
      overrides: [{ provide: PROBE_BUDGET_MS, useValue: 200 }],
    })
  })
  afterAll(async () => {
    await ctx.close()
  })

  it('o prazo total corta a sondagem: a consulta lenta é cancelada e as seguintes voltam skipped', async () => {
    const connection = await createConnection(
      ctx.db,
      ctx.app.get(CryptoService),
      {
        name: 'Lenta',
        type: 'POSTGRES',
      },
    )
    const user = await createUser(ctx.db, {
      email: 'sonda@x.com',
      role: 'EDITOR',
    })
    ctx.sql.POSTGRES.whenRead('FROM lenta', 'hang')
    ctx.sql.POSTGRES.whenRead('FROM rapida', { keys: ['n'], rows: [[1]] })
    const widget = (id: string, cypher: string) => ({
      id,
      title: id,
      cypher,
      visualization: 'TABLE' as const,
      config: {},
      layout: { x: 0, y: 0, w: 4, h: 4 },
    })
    const started = Date.now()
    const probes = await ctx.app
      .get(WidgetProbeService)
      .probe(
        { ...user, mustChangePassword: false } as never,
        { id: connection.id, dialect: 'PostgreSQL' },
        [
          widget('rapida', 'SELECT 1 AS n FROM rapida'),
          widget('lenta', 'SELECT * FROM lenta'),
          widget('depois', 'SELECT 1 AS n FROM rapida'),
        ],
        [],
      )
    expect(Date.now() - started).toBeLessThan(5_000)
    expect(probes).toEqual([
      { widgetId: 'rapida', title: 'rapida', columns: ['n'] },
      { widgetId: 'lenta', title: 'lenta', skipped: true },
      { widgetId: 'depois', title: 'depois', skipped: true },
    ])
  })
})

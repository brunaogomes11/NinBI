import {
  type DashboardOperation,
  dashboardOperationsSchema,
} from '@ninbi/contracts'
import { describe, expect, it } from 'vitest'
import {
  applyOperations,
  type DashboardDraft,
  type OperationContext,
  OperationError,
} from '../../src/mcp-server/dashboard-operations'

const TAB = '33333333-3333-4333-8333-333333333333'
const WIDGET = '44444444-4444-4444-8444-444444444444'

const draft: DashboardDraft = {
  version: 1,
  name: 'Vendas',
  connectionId: '11111111-1111-4111-8111-111111111111',
  refreshIntervalSec: 0,
  filters: [],
  tabs: [
    {
      id: TAB,
      name: 'Aba 1',
      widgets: [
        {
          id: WIDGET,
          title: 'A',
          cypher: 'SELECT 1 AS n',
          visualization: 'TABLE',
          config: {},
          layout: { x: 0, y: 0, w: 4, h: 4 },
        },
      ],
    },
  ],
}

const context: OperationContext = {
  newId: () => 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
  connectionExists: () => true,
  validateQuery: () => null,
}

const apply = (operation: object) =>
  applyOperations(
    draft,
    dashboardOperationsSchema.parse([operation]) as DashboardOperation[],
    context,
  )

function reason(operation: object): string {
  try {
    apply(operation)
  } catch (error) {
    if (error instanceof OperationError) return error.reason
    throw error
  }
  throw new Error('esperava recusa')
}

const update = { type: 'update_widget', widgetId: WIDGET, title: 'B' }
const create = {
  type: 'create_widget',
  tabId: TAB,
  title: 'Novo',
  query: 'SELECT 1 AS n',
  visualization: 'TABLE',
}

describe('campos de medida no lugar errado', () => {
  it.each([{ size: 'G' }, { layout: { x: 0, y: 0, w: 12, h: 5 } }])(
    'TAM-32 update_widget com %o é recusado e aponta move_widget',
    (extra) => {
      expect(reason({ ...update, ...extra })).toContain('use move_widget')
    },
  )

  it.each([
    { ...create, layout: { x: 0, y: 4, size: 'G' } },
    {
      type: 'move_widget',
      widgetId: WIDGET,
      layout: { x: 0, y: 0, size: 'G' },
    },
  ])('TAM-33 size dentro de layout em $type é recusado', (operation) => {
    expect(reason(operation)).toContain('informe size na própria operação')
  })

  it('TAM-32 os demais campos desconhecidos continuam ignorados', () => {
    expect(apply({ ...update, qualquer: 1 }).changes).toEqual([
      'Widget alterado: B',
    ])
  })
})

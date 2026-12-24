import {
  type DashboardOperation,
  dashboardOperationsSchema,
  WIDGET_SIZES,
  type WidgetLayoutDto,
} from '@ninbi/contracts'
import { describe, expect, it } from 'vitest'
import {
  applyOperations,
  type DashboardDraft,
  type DraftWidget,
  type OperationContext,
  OperationError,
} from '../../src/mcp-server/dashboard-operations'

const TAB = '33333333-3333-4333-8333-333333333333'
const OTHER_TAB = '99999999-9999-4999-8999-999999999999'
const A = '44444444-4444-4444-8444-444444444444'
const B = '55555555-5555-4555-8555-555555555555'

const widget = (
  id: string,
  title: string,
  layout: WidgetLayoutDto,
): DraftWidget => ({
  id,
  title,
  cypher: 'SELECT 1 AS n',
  visualization: 'TABLE',
  config: {},
  layout,
})

/** A aba 1 tem o widget `A` com o layout pedido e, se informado, o `B`. */
function draft(a: WidgetLayoutDto, b?: WidgetLayoutDto): DashboardDraft {
  return {
    version: 1,
    name: 'Vendas',
    connectionId: '11111111-1111-4111-8111-111111111111',
    refreshIntervalSec: 0,
    filters: [],
    tabs: [
      {
        id: TAB,
        name: 'Aba 1',
        widgets: [widget(A, 'A', a), ...(b ? [widget(B, 'B', b)] : [])],
      },
      { id: OTHER_TAB, name: 'Aba 2', widgets: [] },
    ],
  }
}

function context(): OperationContext {
  let n = 0
  return {
    newId: () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(++n).padStart(12, '0')}`,
    connectionExists: () => true,
    validateQuery: () => null,
  }
}

const apply = (base: DashboardDraft, ...ops: object[]) =>
  applyOperations(
    base,
    dashboardOperationsSchema.parse(ops) as DashboardOperation[],
    context(),
  )

function reason(base: DashboardDraft, ...ops: object[]): string {
  try {
    apply(base, ...ops)
  } catch (error) {
    if (error instanceof OperationError) return error.reason
    throw error
  }
  throw new Error('esperava recusa')
}

const layoutOf = (result: ReturnType<typeof apply>, title: string) =>
  result.input.tabs
    .flatMap((tab) => tab.widgets)
    .find((item) => item.title === title)?.layout

const create = (extra: object = {}) => ({
  type: 'create_widget',
  tabId: OTHER_TAB,
  title: 'Novo',
  query: 'SELECT 1 AS n',
  visualization: 'TABLE',
  ...extra,
})
const move = (extra: object = {}) => ({
  type: 'move_widget',
  widgetId: A,
  ...extra,
})

const FREE = { x: 0, y: 0, w: 4, h: 4 }

describe('tamanho do widget pelo MCP', () => {
  it('TAM-27 widget novo sem pedido nasce M; com size, o NinBI posiciona', () => {
    expect(layoutOf(apply(draft(FREE), create()), 'Novo')).toEqual({
      x: 0,
      y: 0,
      ...WIDGET_SIZES.M,
    })
    for (const size of ['P', 'M', 'G'] as const) {
      expect(layoutOf(apply(draft(FREE), create({ size })), 'Novo')).toEqual({
        x: 0,
        y: 0,
        ...WIDGET_SIZES[size],
      })
    }
  })

  it('TAM-27 size com posição, sem w e h', () => {
    const result = apply(
      draft(FREE),
      create({ size: 'P', layout: { x: 9, y: 2 } }),
    )
    expect(layoutOf(result, 'Novo')).toEqual({ x: 9, y: 2, w: 3, h: 2 })
    expect(result.placedWidgetIds).toHaveLength(1)
  })

  it.each([
    [2, 'P'],
    [3, 'P'],
    [4, 'M'],
    [8, 'M'],
    [9, 'G'],
    [12, 'G'],
  ] as const)('TAM-28 w/h livre com w=%i vira %s', (w, size) => {
    const result = apply(
      draft(FREE),
      create({ layout: { x: 0, y: 0, w, h: 7 } }),
    )
    expect(layoutOf(result, 'Novo')).toEqual({
      x: 0,
      y: 0,
      ...WIDGET_SIZES[size],
    })
  })

  it('TAM-28 size com w/h iguais a ele é aceito; diferentes, recusado', () => {
    const same = apply(
      draft(FREE),
      create({ size: 'G', layout: { x: 0, y: 0, ...WIDGET_SIZES.G } }),
    )
    expect(layoutOf(same, 'Novo')).toEqual({ x: 0, y: 0, ...WIDGET_SIZES.G })
    for (const op of [
      create({ size: 'M', layout: { x: 0, y: 0, w: 4, h: 4 } }),
      create({ size: 'M', layout: { x: 0, y: 0, h: 5 } }),
      move({ size: 'P', layout: { x: 0, y: 0, w: 4 } }),
    ]) {
      expect(reason(draft(FREE), op)).toMatch(/^size [PMG] é \d+x\d+, mas/)
    }
  })

  it('TAM-29 mover sem size, ou repetindo a medida, mantém a medida livre', () => {
    const position = { x: 5, y: 3 }
    for (const extra of [
      { layout: position },
      { layout: { ...position, w: 4, h: 4 } },
      { layout: { ...position, w: 4 } },
    ]) {
      expect(layoutOf(apply(draft(FREE), move(extra)), 'A')).toEqual({
        ...position,
        w: 4,
        h: 4,
      })
    }
    expect(layoutOf(apply(draft(FREE), move()), 'A')).toEqual(FREE)
  })

  it('TAM-29 trocar de aba sem size mantém a medida, até a mais alta que a IA poderia criar', () => {
    const tall = { x: 4, y: 2, w: 5, h: 15 }
    const result = apply(draft(tall), move({ tabId: OTHER_TAB }))
    expect(layoutOf(result, 'A')).toEqual({ x: 0, y: 0, w: 5, h: 15 })
  })

  it('TAM-28 mover com w/h diferente arredonda como o assistente', () => {
    const result = apply(
      draft(FREE),
      move({ layout: { x: 0, y: 0, w: 10, h: 4 } }),
    )
    expect(layoutOf(result, 'A')).toEqual({ x: 0, y: 0, ...WIDGET_SIZES.G })
  })

  it('TAM-30 só size mantém o lugar, recua na borda e desce se bater', () => {
    const inPlace = apply(
      draft({ x: 8, y: 1, w: 4, h: 4 }),
      move({ size: 'M' }),
    )
    expect(layoutOf(inPlace, 'A')).toEqual({ x: 6, y: 1, ...WIDGET_SIZES.M })

    const blocked = apply(
      draft(FREE, { x: 4, y: 0, w: 4, h: 4 }),
      move({ size: 'M' }),
    )
    expect(layoutOf(blocked, 'A')).toEqual({ x: 0, y: 4, ...WIDGET_SIZES.M })
    expect(layoutOf(blocked, 'B')).toEqual({ x: 4, y: 0, w: 4, h: 4 })
  })

  it('TAM-30 depois de arredondar, x + w continua limitado a 12 e a recusa diz o tamanho', () => {
    expect(
      reason(draft(FREE), create({ layout: { x: 8, y: 0, w: 4, h: 4 } })),
    ).toBe(
      'layout inválido: x >= 0, y >= 0 e x + w <= 12; o tamanho do widget é M (6x4)',
    )
    expect(reason(draft(FREE), move({ layout: { x: 10, y: 0 } }))).toContain(
      'medida livre 4x4',
    )
  })

  it('TAM-30 sobreposição depois de arredondar é recusada com o tamanho final', () => {
    const base = draft(FREE, { x: 4, y: 0, w: 4, h: 4 })
    const refusal = reason(base, move({ layout: { x: 0, y: 0, w: 5, h: 4 } }))
    expect(refusal).toContain('sobrepõe o widget "B"')
    expect(refusal).toContain('ficou no tamanho M (6x4)')
  })

  it('TAM-27 tamanho fora de P, M e G é recusado antes de aplicar', () => {
    for (const size of ['X', 'm', null, 2]) {
      expect(
        dashboardOperationsSchema.safeParse([create({ size })]).success,
      ).toBe(false)
    }
  })

  it.each([
    ['P', 10],
    ['M', 7],
    ['G', 1],
  ] as const)('TAM-30 %s que passa da coluna 12 é recusado', (size, x) => {
    expect(
      reason(draft(FREE), create({ size, layout: { x, y: 0 } })),
    ).toContain(`e x + w <= 12; o tamanho do widget é ${size} (`)
  })

  it('TAM-30 widget criado e redimensionado na mesma chamada sai com o tamanho final', () => {
    const result = apply(draft(FREE), create({ ref: 'novo', size: 'P' }), {
      type: 'move_widget',
      widgetId: 'novo',
      size: 'G',
    })
    expect(layoutOf(result, 'Novo')).toEqual({ x: 0, y: 0, ...WIDGET_SIZES.G })
    expect(result.placedWidgetIds).toHaveLength(1)
  })
})

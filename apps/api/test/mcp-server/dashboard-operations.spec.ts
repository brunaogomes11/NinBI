import type { DashboardFilter, DashboardOperation } from '@ninbi/contracts'
import { describe, expect, it } from 'vitest'
import {
  applyOperations,
  type DashboardDraft,
  type OperationContext,
  OperationError,
} from '../../src/mcp-server/dashboard-operations'
import { validateReadOnlySql } from '../../src/queries/read-only-sql'

const CONN = '11111111-1111-4111-8111-111111111111'
const OTHER_CONN = '22222222-2222-4222-8222-222222222222'
const TAB = '33333333-3333-4333-8333-333333333333'
const WIDGET = '44444444-4444-4444-8444-444444444444'
const MCP_WIDGET = '55555555-5555-4555-8555-555555555555'
const FILTER = '66666666-6666-4666-8666-666666666666'

function draft(): DashboardDraft {
  return {
    version: 3,
    name: 'Vendas',
    connectionId: CONN,
    refreshIntervalSec: 0,
    filters: [
      {
        id: FILTER,
        label: 'Loja',
        parameter: 'loja',
        type: 'TEXT',
        options: null,
        defaultValue: null,
      },
    ],
    tabs: [
      {
        id: TAB,
        name: 'Aba 1',
        widgets: [
          {
            id: WIDGET,
            title: 'Total',
            cypher: 'SELECT sum(valor) AS total FROM pedidos',
            visualization: 'KPI',
            config: { mapping: { value: 'total', change: null } },
            layout: { x: 0, y: 0, w: 4, h: 4 },
          },
          {
            id: MCP_WIDGET,
            title: 'Chamados',
            cypher: null,
            mcpCall: {
              connectionId: OTHER_CONN,
              tool: 'list',
              listPath: ['records'],
              arguments: {},
              filterBindings: {},
            },
            visualization: 'TABLE',
            config: {},
            layout: { x: 4, y: 0, w: 4, h: 4 },
          },
        ],
      },
    ],
  }
}

function context(): OperationContext {
  let n = 0
  return {
    newId: () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(++n).padStart(12, '0')}`,
    connectionExists: (id) => id === CONN || id === OTHER_CONN,
    validateQuery: (_connectionId, query) => {
      const check = validateReadOnlySql(query, 'POSTGRES')
      return check.ok ? null : check.message
    },
  }
}

const apply = (ops: unknown[], base = draft()) =>
  applyOperations(base, ops as DashboardOperation[], context())

function refusal(ops: unknown[], base = draft()): OperationError {
  try {
    apply(ops, base)
  } catch (error) {
    if (error instanceof OperationError) return error
    throw error
  }
  throw new Error('esperava recusa')
}

const allWidgets = (input: ReturnType<typeof apply>['input']) =>
  input.tabs.flatMap((tab) => tab.widgets)

describe('applyOperations', () => {
  it('MCPS-20 cria aba e widget ligados por ref, com layout automático', () => {
    const result = apply([
      { type: 'create_tab', ref: 'detalhe', name: 'Detalhe' },
      {
        type: 'create_widget',
        ref: 'barras',
        tabId: 'detalhe',
        title: 'Por mês',
        query: 'SELECT mes, sum(valor) AS total FROM pedidos GROUP BY mes',
        visualization: 'BAR',
        config: {
          mapping: {
            x: 'mes',
            series: ['total'],
            stacked: false,
            horizontal: false,
          },
        },
      },
      {
        type: 'create_widget',
        tabId: 'detalhe',
        title: 'Tabela',
        query: 'SELECT * FROM pedidos',
        visualization: 'TABLE',
      },
    ])
    const tab = result.input.tabs[1]
    expect(tab?.name).toBe('Detalhe')
    expect(tab?.widgets.map((widget) => widget.title)).toEqual([
      'Por mês',
      'Tabela',
    ])
    expect(tab?.widgets[0]?.layout).toEqual({ x: 0, y: 0, w: 6, h: 4 })
    expect(tab?.widgets[1]?.layout).toEqual({ x: 0, y: 4, w: 6, h: 4 })
    expect(result.probeWidgetIds).toEqual(
      tab?.widgets.map((widget) => widget.id),
    )
    expect(result.changes).toEqual([
      'Aba criada: Detalhe',
      'Widget criado: Por mês',
      'Widget criado: Tabela',
    ])
    expect(result.input.version).toBe(3)
  })

  it('MCPS-20 altera widget (título, consulta e visualização com config nova) e marca para sondar', () => {
    const result = apply([
      {
        type: 'update_widget',
        widgetId: WIDGET,
        title: 'Total geral',
        query: 'SELECT loja, sum(valor) AS total FROM pedidos GROUP BY loja',
        visualization: 'PIE',
        config: { mapping: { category: 'loja', value: 'total', donut: true } },
      },
    ])
    const widget = allWidgets(result.input).find((item) => item.id === WIDGET)
    expect(widget).toMatchObject({
      title: 'Total geral',
      cypher: 'SELECT loja, sum(valor) AS total FROM pedidos GROUP BY loja',
      visualization: 'PIE',
      config: { mapping: { category: 'loja', value: 'total', donut: true } },
    })
    expect(result.probeWidgetIds).toEqual([WIDGET])
  })

  it('MCPS-20 só o título não reexecuta a consulta', () => {
    const result = apply([
      { type: 'update_widget', widgetId: WIDGET, title: 'Novo' },
    ])
    expect(result.probeWidgetIds).toEqual([])
  })

  it('MCPS-20 move, redimensiona, remove widget e aba, renomeia e muda o intervalo', () => {
    const result = apply([
      { type: 'create_tab', ref: 't2', name: 'Outra' },
      { type: 'move_widget', widgetId: WIDGET, tabId: 't2' },
      {
        type: 'move_widget',
        widgetId: MCP_WIDGET,
        layout: { x: 0, y: 0, w: 12, h: 6 },
      },
      { type: 'rename_tab', tabId: TAB, name: 'Principal' },
      { type: 'rename_dashboard', name: 'Vendas 2027' },
      { type: 'set_refresh_interval', seconds: 300 },
    ])
    expect(result.input.name).toBe('Vendas 2027')
    expect(result.input.refreshIntervalSec).toBe(300)
    expect(
      result.input.tabs.map((tab) => [tab.name, tab.widgets.map((w) => w.id)]),
    ).toEqual([
      ['Principal', [MCP_WIDGET]],
      ['Outra', [WIDGET]],
    ])
    expect(result.input.tabs[0]?.widgets[0]?.layout).toEqual({
      x: 0,
      y: 0,
      w: 12,
      h: 5,
    })

    const removed = apply([
      { type: 'create_tab', ref: 't2', name: 'Outra' },
      { type: 'remove_widget', widgetId: WIDGET },
      { type: 'remove_tab', tabId: TAB },
    ])
    expect(removed.input.tabs.map((tab) => tab.name)).toEqual(['Outra'])
  })

  it('MCPS-20 cria, altera e remove filtros; remover tira o cross-filter de quem usava', () => {
    const result = apply([
      {
        type: 'create_filter',
        ref: 'cat',
        label: 'Categoria',
        parameter: 'categoria',
        filterType: 'SINGLE_SELECT',
        options: { source: 'STATIC', values: ['A', 'B'] },
      },
      {
        type: 'create_widget',
        tabId: TAB,
        title: 'Por categoria',
        query:
          'SELECT categoria, count(*) AS n FROM pedidos GROUP BY categoria',
        visualization: 'BAR',
        config: {
          mapping: {
            x: 'categoria',
            series: ['n'],
            stacked: false,
            horizontal: true,
          },
          crossFilter: { filterId: 'cat', column: 'categoria' },
        },
      },
      { type: 'update_filter', filterId: FILTER, label: 'Loja física' },
    ])
    const filters = result.input.filters as DashboardFilter[]
    const created = filters.find((filter) => filter.parameter === 'categoria')
    const widget = allWidgets(result.input).find(
      (item) => item.title === 'Por categoria',
    )
    expect(widget?.config.crossFilter).toEqual({
      filterId: created?.id,
      column: 'categoria',
    })
    expect(filters.find((filter) => filter.id === FILTER)?.label).toBe(
      'Loja física',
    )

    const base = draft()
    base.tabs[0]?.widgets.push({
      id: '77777777-7777-4777-8777-777777777777',
      title: 'Clique',
      cypher: 'SELECT loja FROM pedidos',
      visualization: 'TABLE',
      config: { crossFilter: { filterId: FILTER, column: 'loja' } },
      layout: { x: 0, y: 4, w: 4, h: 4 },
    })
    const without = apply([{ type: 'remove_filter', filterId: FILTER }], base)
    expect(without.input.filters).toEqual([])
    expect(
      allWidgets(without.input).find((item) => item.title === 'Clique')?.config,
    ).toEqual({})
  })

  it('MCPS-20 filtro sem valor padrão recebe o vazio do tipo; trocar o tipo zera o padrão', () => {
    const result = apply([
      {
        type: 'create_filter',
        label: 'Lojas',
        parameter: 'lojas',
        filterType: 'MULTI_SELECT',
        options: { source: 'STATIC', values: ['Centro', 'Norte'] },
      },
      {
        type: 'create_filter',
        label: 'Período',
        parameter: 'periodo',
        filterType: 'DATE_RANGE',
      },
      // O filtro TEXT existente vira DATE_RANGE sem dizer o padrão.
      { type: 'update_filter', filterId: FILTER, filterType: 'DATE_RANGE' },
    ])
    const byParameter = Object.fromEntries(
      ((result.input.filters ?? []) as DashboardFilter[]).map((filter) => [
        filter.parameter,
        filter,
      ]),
    )
    expect(byParameter.lojas?.defaultValue).toEqual([])
    expect(byParameter.periodo?.defaultValue).toEqual({
      start: null,
      end: null,
    })
    expect(byParameter.loja).toMatchObject({
      type: 'DATE_RANGE',
      defaultValue: { start: null, end: null },
    })
  })

  it('MCPS-20 só renomear o filtro mantém o valor padrão dele', () => {
    const base = draft()
    base.filters[0] = {
      ...base.filters[0],
      defaultValue: 'Centro',
    } as DashboardFilter
    const result = apply(
      [{ type: 'update_filter', filterId: FILTER, label: 'Loja principal' }],
      base,
    )
    expect(result.input.filters?.[0]).toMatchObject({
      label: 'Loja principal',
      defaultValue: 'Centro',
    })
  })

  it('MCPS-22 widget posto em cima de outro na mesma aba é recusado com o índice da operação', () => {
    const base = draft()
    const existing = base.tabs[0]?.widgets[0]
    if (!existing) throw new Error('rascunho sem widget')
    const error = refusal(
      [
        { type: 'rename_tab', tabId: TAB, name: 'Vendas' },
        {
          type: 'create_widget',
          tabId: TAB,
          title: 'Em cima',
          query: 'SELECT 1 AS n',
          visualization: 'KPI',
          config: { mapping: { value: 'n', change: null } },
          layout: { ...existing.layout },
        },
      ],
      base,
    )
    expect(error.index).toBe(1)
    expect(error.message).toContain(`sobrepõe o widget "${existing.title}"`)
  })

  it('MCPS-20 trocar dois widgets de lugar em duas operações funciona', () => {
    const base = draft()
    const tab = base.tabs[0]
    if (!tab) throw new Error('rascunho sem aba')
    const first = tab.widgets[0]
    if (!first) throw new Error('rascunho sem widget')
    const secondLayout = {
      x: first.layout.x,
      y: first.layout.y + first.layout.h + 4,
      w: first.layout.w,
      h: first.layout.h,
    }
    tab.widgets.push({
      ...first,
      id: '77777777-7777-4777-8777-777777777777',
      title: 'Segundo',
      layout: secondLayout,
    })
    const result = apply(
      [
        { type: 'move_widget', widgetId: first.id, layout: secondLayout },
        {
          type: 'move_widget',
          widgetId: '77777777-7777-4777-8777-777777777777',
          layout: first.layout,
        },
      ],
      base,
    )
    const layouts = Object.fromEntries(
      allWidgets(result.input).map((widget) => [widget.id, widget.layout]),
    )
    expect(layouts[first.id]).toEqual(secondLayout)
    expect(layouts['77777777-7777-4777-8777-777777777777']).toEqual(
      first.layout,
    )
  })

  it('MCPS-22 consulta com escrita recusa a chamada inteira com o índice da operação', () => {
    const error = refusal([
      { type: 'rename_dashboard', name: 'Ok' },
      {
        type: 'create_widget',
        tabId: TAB,
        title: 'Apaga',
        query: 'DELETE FROM pedidos',
        visualization: 'TABLE',
      },
    ])
    expect(error.index).toBe(1)
    expect(error.message).toMatch(/^Operação 2: /)
    const update = refusal([
      {
        type: 'update_widget',
        widgetId: WIDGET,
        query: 'UPDATE pedidos SET valor = 0',
      },
    ])
    expect(update.index).toBe(0)
  })

  it('MCPS-22 config que não combina com a visualização é recusado', () => {
    expect(
      refusal([
        {
          type: 'create_widget',
          tabId: TAB,
          title: 'Barras',
          query: 'SELECT 1 AS n',
          visualization: 'BAR',
          config: { mapping: { x: 'n' } },
        },
      ]).reason,
    ).toContain('config inválido para BAR')
    expect(
      refusal([
        { type: 'update_widget', widgetId: WIDGET, visualization: 'LINE' },
      ]).reason,
    ).toContain('informe o config')
  })

  it('MCPS-22 cross-filter para filtro inexistente ou de tipo não aceito é recusado', () => {
    const error = refusal([
      {
        type: 'create_widget',
        tabId: TAB,
        title: 'X',
        query: 'SELECT 1 AS n',
        visualization: 'TABLE',
        config: { crossFilter: { filterId: 'nao-existe', column: 'n' } },
      },
    ])
    expect(error.reason).toBeTruthy()
  })

  it('alvos inexistentes, ref repetida, última aba e layout fora da grade são recusados', () => {
    for (const [ops, reason] of [
      [[{ type: 'rename_tab', tabId: 'x', name: 'A' }], 'aba x não existe'],
      [[{ type: 'remove_widget', widgetId: 'x' }], 'widget x não existe'],
      [
        [{ type: 'update_filter', filterId: 'x', label: 'A' }],
        'filtro x não existe',
      ],
      [[{ type: 'remove_tab', tabId: TAB }], 'ao menos uma aba'],
      [
        [
          { type: 'create_tab', ref: 'a', name: 'A' },
          { type: 'create_tab', ref: 'a', name: 'B' },
        ],
        'ref "a" repetida',
      ],
      [
        [
          {
            type: 'move_widget',
            widgetId: WIDGET,
            layout: { x: 10, y: 0, w: 4, h: 4 },
          },
        ],
        'layout inválido',
      ],
      [
        [
          {
            type: 'set_connection',
            connectionId: '99999999-9999-4999-8999-999999999999',
          },
        ],
        'não existe',
      ],
      [[{ type: 'rename_dashboard', name: '   ' }], 'vazio'],
    ] as [unknown[], string][]) {
      expect(refusal(ops).reason).toContain(reason)
    }
  })

  it('a recusa não altera o rascunho de origem', () => {
    const base = draft()
    const before = structuredClone(base)
    refusal(
      [
        { type: 'rename_dashboard', name: 'Mudou' },
        { type: 'remove_widget', widgetId: 'nao-existe' },
      ],
      base,
    )
    expect(base).toEqual(before)
  })

  it('widget de fonte MCP só aceita título, mover e remover', () => {
    expect(
      apply([{ type: 'update_widget', widgetId: MCP_WIDGET, title: 'Fila' }])
        .changes,
    ).toEqual(['Widget alterado: Fila'])
    for (const op of [
      { type: 'update_widget', widgetId: MCP_WIDGET, query: 'SELECT 1' },
      {
        type: 'update_widget',
        widgetId: MCP_WIDGET,
        visualization: 'KPI',
        config: {},
      },
    ]) {
      expect(refusal([op]).reason).toContain('fonte MCP')
    }
    const removed = apply([{ type: 'remove_widget', widgetId: MCP_WIDGET }])
    expect(allWidgets(removed.input).map((widget) => widget.id)).toEqual([
      WIDGET,
    ])
  })

  it('trocar a conexão revalida e sonda as consultas existentes; sem conexão recusa', () => {
    const result = apply([{ type: 'set_connection', connectionId: OTHER_CONN }])
    expect(result.input.connectionId).toBe(OTHER_CONN)
    expect(result.probeWidgetIds).toEqual([WIDGET])
    expect(
      refusal([{ type: 'set_connection', connectionId: null }]).reason,
    ).toContain('não tem conexão')
  })

  it('trocar a conexão revalida também as opções de filtro por consulta', () => {
    const base = draft()
    base.filters.push({
      id: '88888888-8888-4888-8888-888888888888',
      label: 'Categoria',
      parameter: 'categoria',
      type: 'SINGLE_SELECT',
      options: {
        source: 'QUERY',
        cypher: 'SELECT DISTINCT categoria FROM produtos',
      },
      defaultValue: null,
    } as DashboardFilter)
    // O widget e o filtro são SQL; a conexão nova só aceita Cypher.
    const ctx: OperationContext = {
      ...context(),
      validateQuery: (connectionId, query) =>
        connectionId === OTHER_CONN && query.startsWith('SELECT')
          ? 'consulta não é Cypher'
          : null,
    }
    const filterOnly = structuredClone(base)
    filterOnly.tabs[0]?.widgets.splice(0, 1)
    try {
      applyOperations(
        filterOnly,
        [{ type: 'set_connection', connectionId: OTHER_CONN }],
        ctx,
      )
      throw new Error('esperava recusa')
    } catch (error) {
      expect(error).toBeInstanceOf(OperationError)
      expect((error as OperationError).reason).toBe('consulta não é Cypher')
    }
  })

  it('opções de filtro por consulta também precisam ser só leitura', () => {
    expect(
      refusal([
        {
          type: 'create_filter',
          label: 'Loja',
          parameter: 'loja2',
          filterType: 'SINGLE_SELECT',
          options: { source: 'QUERY', cypher: 'DROP TABLE lojas' },
        },
      ]).index,
    ).toBe(0)
  })
})

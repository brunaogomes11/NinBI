import {
  type ConnectionDto,
  type CrossFilterConfig,
  type DashboardDto,
  type DashboardFilter,
  type DashboardSaveInput,
  filterParameterNames,
  MESSAGES,
  type RefreshInterval,
  WIDGET_SIZES,
  type WidgetDto,
  type WidgetLayout,
  type WidgetSize,
  type WidgetVisualization,
} from '@ninbi/contracts'
import {
  type GridItem,
  type MoveDirection,
  moveItem,
  resizeItem,
} from './grid-layout'

/** O dashboard como a pessoa o está editando, antes de salvar. */
export interface DashboardDraft {
  version: number
  name: string
  connectionId: string | null
  tabs: DashboardDto['tabs']
  filters: DashboardFilter[]
  refreshIntervalSec: number
}

const NEW_WIDGET_SIZE = WIDGET_SIZES.M

export function fromDto(dto: DashboardDto): DashboardDraft {
  return structuredClone({
    version: dto.version,
    name: dto.name,
    connectionId: dto.connectionId,
    tabs: dto.tabs,
    filters: dto.filters,
    refreshIntervalSec: dto.refreshIntervalSec,
  })
}

/** O corpo do `PUT /api/dashboards/:id`: o rascunho inteiro, com a versão que ele leu. */
export function toSavePayload(draft: DashboardDraft): DashboardSaveInput {
  return {
    version: draft.version,
    name: draft.name,
    connectionId: draft.connectionId,
    filters: draft.filters,
    refreshIntervalSec: draft.refreshIntervalSec as RefreshInterval,
    tabs: draft.tabs.map((tab) => ({
      id: tab.id,
      name: tab.name,
      widgets: tab.widgets.map((widget) => ({
        id: widget.id,
        title: widget.title,
        cypher: widget.cypher,
        ...(widget.mcpCall ? { mcpCall: widget.mcpCall } : {}),
        visualization: widget.visualization as WidgetVisualization,
        config: widget.config,
        layout: widget.layout,
      })),
    })),
  }
}

/** Acrescenta a aba "Aba N", com N igual ao número de abas depois de adicionar. */
export function addTab(
  draft: DashboardDraft,
  id: string = crypto.randomUUID(),
): DashboardDraft {
  return {
    ...draft,
    tabs: [
      ...draft.tabs,
      { id, name: `Aba ${draft.tabs.length + 1}`, widgets: [] },
    ],
  }
}

/** Acrescenta uma aba com id e nome já definidos, vazia, depois das existentes. */
export function insertTab(
  draft: DashboardDraft,
  tab: { id: string; name: string },
): DashboardDraft {
  return {
    ...draft,
    tabs: [...draft.tabs, { id: tab.id, name: tab.name, widgets: [] }],
  }
}

export function renameTab(
  draft: DashboardDraft,
  tabId: string,
  name: string,
): DashboardDraft {
  return {
    ...draft,
    tabs: draft.tabs.map((tab) => (tab.id === tabId ? { ...tab, name } : tab)),
  }
}

export function removeTab(
  draft: DashboardDraft,
  tabId: string,
): DashboardDraft {
  return { ...draft, tabs: draft.tabs.filter((tab) => tab.id !== tabId) }
}

/** A aba que fica ativa quando `removedId` sai: a seguinte ou, se era a última, a anterior (ABA-12). */
export function tabAfterRemoval(
  tabs: { id: string }[],
  removedId: string,
): string | undefined {
  const index = tabs.findIndex((tab) => tab.id === removedId)
  return (tabs[index + 1] ?? tabs[index - 1])?.id
}

function mapTab(
  draft: DashboardDraft,
  tabId: string,
  change: (widgets: WidgetDto[]) => WidgetDto[],
): DashboardDraft {
  return {
    ...draft,
    tabs: draft.tabs.map((tab) =>
      tab.id === tabId ? { ...tab, widgets: change(tab.widgets) } : tab,
    ),
  }
}

/** Widget médio, "Novo widget", abaixo do último da aba. */
export function addWidget(
  draft: DashboardDraft,
  tabId: string,
  id: string = crypto.randomUUID(),
): DashboardDraft {
  return mapTab(draft, tabId, (widgets) => {
    const y = widgets.reduce(
      (bottom, widget) => Math.max(bottom, widget.layout.y + widget.layout.h),
      0,
    )
    return [
      ...widgets,
      {
        id,
        title: MESSAGES.newWidget,
        cypher: null,
        hasQuery: false,
        visualization: 'TABLE',
        config: {},
        layout: { x: 0, y, ...NEW_WIDGET_SIZE },
        parameters: [],
      },
    ]
  })
}

/** Acrescenta um widget pronto ao fim da aba. */
export function insertWidget(
  draft: DashboardDraft,
  tabId: string,
  widget: WidgetDto,
): DashboardDraft {
  return mapTab(draft, tabId, (widgets) => [...widgets, widget])
}

export function updateWidget(
  draft: DashboardDraft,
  tabId: string,
  widgetId: string,
  changes: Partial<
    Pick<WidgetDto, 'title' | 'cypher' | 'mcpCall' | 'visualization' | 'config'>
  >,
): DashboardDraft {
  return mapTab(draft, tabId, (widgets) =>
    widgets.map((widget) =>
      widget.id === widgetId
        ? {
            ...widget,
            ...changes,
            ...(Object.hasOwn(changes, 'mcpCall')
              ? { sourceKind: changes.mcpCall ? ('MCP' as const) : undefined }
              : {}),
            hasQuery:
              changes.cypher === undefined
                ? widget.hasQuery
                : Boolean(changes.mcpCall) ||
                  (changes.cypher ?? '').trim() !== '',
          }
        : widget,
    ),
  )
}

export function removeWidget(
  draft: DashboardDraft,
  tabId: string,
  widgetId: string,
): DashboardDraft {
  return mapTab(draft, tabId, (widgets) =>
    widgets.filter((widget) => widget.id !== widgetId),
  )
}

/** Grava posição e tamanho dos widgets de uma aba, pelo id; sem mudança devolve o mesmo rascunho. */
export function setLayout(
  draft: DashboardDraft,
  tabId: string,
  layouts: Record<string, WidgetLayout>,
): DashboardDraft {
  const same = (a: WidgetLayout, b: WidgetLayout) =>
    a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
  const tab = draft.tabs.find((candidate) => candidate.id === tabId)
  if (
    !tab ||
    tab.widgets.every((widget) => {
      const layout = layouts[widget.id]
      return !layout || same(layout, widget.layout)
    })
  ) {
    return draft
  }
  return mapTab(draft, tabId, (widgets) =>
    widgets.map((widget) => {
      const layout = layouts[widget.id]
      return layout ? { ...widget, layout } : widget
    }),
  )
}

function rearrange(
  draft: DashboardDraft,
  tabId: string,
  change: (items: GridItem[]) => GridItem[],
): DashboardDraft {
  const tab = draft.tabs.find((candidate) => candidate.id === tabId)
  if (!tab) return draft
  const items = change(
    tab.widgets.map((widget) => ({ id: widget.id, ...widget.layout })),
  )
  return setLayout(
    draft,
    tabId,
    Object.fromEntries(items.map(({ id, ...layout }) => [id, layout])),
  )
}

/** Troca o widget para P, M ou G, sem sobrepor os outros (TAM-02). */
export function setWidgetSize(
  draft: DashboardDraft,
  tabId: string,
  widgetId: string,
  size: WidgetSize,
): DashboardDraft {
  return rearrange(draft, tabId, (items) => resizeItem(items, widgetId, size))
}

/** Move o widget pelas setas (TAM-20). */
export function moveWidget(
  draft: DashboardDraft,
  tabId: string,
  widgetId: string,
  direction: MoveDirection,
): DashboardDraft {
  return rearrange(draft, tabId, (items) =>
    moveItem(items, widgetId, direction),
  )
}

export function setName(draft: DashboardDraft, name: string): DashboardDraft {
  return { ...draft, name }
}

export function setConnection(
  draft: DashboardDraft,
  connectionId: string | null,
): DashboardDraft {
  return { ...draft, connectionId }
}

/**
 * Trocar para uma conexão de outro tipo pede confirmação quando há consulta escrita
 * (de widget ou de filtro de seleção) que ficaria na linguagem errada.
 */
export function connectionSwitchNeedsConfirm(
  draft: DashboardDraft,
  connections: Pick<ConnectionDto, 'id' | 'type'>[],
  nextId: string,
): boolean {
  const current = connections.find((item) => item.id === draft.connectionId)
  const next = connections.find((item) => item.id === nextId)
  if (!current || !next || current.type === next.type) return false
  const widgetQuery = draft.tabs.some((tab) =>
    tab.widgets.some((widget) => (widget.cypher ?? '').trim() !== ''),
  )
  const filterQuery = draft.filters.some(
    (filter) =>
      filter.options?.source === 'QUERY' &&
      (filter.options.cypher ?? '').trim() !== '',
  )
  return widgetQuery || filterQuery
}

export function addFilter(
  draft: DashboardDraft,
  filter: DashboardFilter,
): DashboardDraft {
  return { ...draft, filters: [...draft.filters, filter] }
}

export function updateFilter(
  draft: DashboardDraft,
  filterId: string,
  filter: DashboardFilter,
): DashboardDraft {
  return {
    ...draft,
    filters: draft.filters.map((f) => (f.id === filterId ? filter : f)),
  }
}

/** Remove o filtro e o "Ao clicar" dos widgets que apontavam para ele (XFL-09). */
export function removeFilter(
  draft: DashboardDraft,
  filterId: string,
): DashboardDraft {
  const removed = draft.filters.find((filter) => filter.id === filterId)
  const parameters = new Set(removed ? filterParameterNames(removed) : [])
  return {
    ...draft,
    filters: draft.filters.filter((f) => f.id !== filterId),
    tabs: draft.tabs.map((tab) => ({
      ...tab,
      widgets: tab.widgets.map((widget) => {
        const crossFilter = widget.config.crossFilter as
          | CrossFilterConfig
          | undefined
        const { crossFilter: _removed, ...config } = widget.config
        const mcpCall = widget.mcpCall
        return {
          ...widget,
          config: crossFilter?.filterId === filterId ? config : widget.config,
          ...(mcpCall
            ? {
                mcpCall: {
                  ...mcpCall,
                  filterBindings: Object.fromEntries(
                    Object.entries(mcpCall.filterBindings).filter(
                      ([, parameter]) => !parameters.has(parameter),
                    ),
                  ),
                },
              }
            : {}),
        }
      }),
    })),
  }
}

export function setRefreshInterval(
  draft: DashboardDraft,
  refreshIntervalSec: number,
): DashboardDraft {
  return { ...draft, refreshIntervalSec }
}

/** Grava ou tira (`null`) o "Ao clicar" do widget, em qualquer aba. */
export function setCrossFilter(
  draft: DashboardDraft,
  widgetId: string,
  crossFilter: CrossFilterConfig | null,
): DashboardDraft {
  return {
    ...draft,
    tabs: draft.tabs.map((tab) => ({
      ...tab,
      widgets: tab.widgets.map((widget) => {
        if (widget.id !== widgetId) return widget
        const { crossFilter: _old, ...config } = widget.config
        return {
          ...widget,
          config: crossFilter ? { ...config, crossFilter } : config,
        }
      }),
    })),
  }
}

/** Há diferença entre o rascunho e o que está salvo? */
export function isDirty(draft: DashboardDraft, saved: DashboardDto): boolean {
  return JSON.stringify(draft) !== JSON.stringify(fromDto(saved))
}

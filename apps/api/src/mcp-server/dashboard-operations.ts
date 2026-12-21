import {
  type DashboardDto,
  type DashboardFilter,
  type DashboardOperation,
  type DashboardSaveInput,
  dashboardFilterSchema,
  dashboardSaveSchema,
  type McpCall,
  MESSAGES,
  type WidgetLayoutDto,
  type WidgetVisualization,
  widgetConfigSchema,
  widgetLayoutSchema,
} from '@ninbi/contracts'
import { placeWidget } from '../assistant/widget-placement'

export interface DraftWidget {
  id: string
  title: string
  cypher: string | null
  mcpCall?: McpCall
  visualization: WidgetVisualization
  config: Record<string, unknown>
  layout: WidgetLayoutDto
}

export interface DraftTab {
  id: string
  name: string
  widgets: DraftWidget[]
}

export interface DashboardDraft {
  version: number
  name: string
  connectionId: string | null
  tabs: DraftTab[]
  filters: DashboardFilter[]
  refreshIntervalSec: number
}

export interface OperationContext {
  newId: () => string
  /** Conexões de banco conhecidas (id), para `set_connection`. */
  connectionExists: (connectionId: string) => boolean
  /** Mensagem de recusa da consulta no idioma da conexão, ou nulo quando é somente leitura. */
  validateQuery: (connectionId: string, query: string) => string | null
}

export interface AppliedOperations {
  input: DashboardSaveInput
  changes: string[]
  /** Widgets criados ou com consulta alterada: os que a sondagem executa (AD-145). */
  probeWidgetIds: string[]
}

/** Operação recusada: nada é gravado e a IA recebe o índice e o motivo (AD-144). */
export class OperationError extends Error {
  constructor(
    readonly index: number,
    readonly reason: string,
  ) {
    super(MESSAGES.invalidOperation(index, reason))
  }
}

const TITLE_MAX = 80
const TAB_NAME_MAX = 40
const DASHBOARD_NAME_MAX = 80

/** Rascunho editável a partir do dashboard lido por quem edita (o Cypher vem junto). */
export function draftFromDto(dto: DashboardDto): DashboardDraft {
  return {
    version: dto.version,
    name: dto.name,
    connectionId: dto.connectionId,
    tabs: dto.tabs.map((tab) => ({
      id: tab.id,
      name: tab.name,
      widgets: tab.widgets.map((widget) => ({
        id: widget.id,
        title: widget.title,
        cypher: widget.cypher,
        ...(widget.mcpCall ? { mcpCall: widget.mcpCall } : {}),
        visualization: widget.visualization as WidgetVisualization,
        config: widget.config,
        layout: { ...widget.layout },
      })),
    })),
    filters: dto.filters.map((filter) => ({ ...filter })),
    refreshIntervalSec: dto.refreshIntervalSec,
  }
}

function text(
  value: string,
  max: number,
  label: string,
  index: number,
): string {
  const trimmed = value.trim()
  if (!trimmed) throw new OperationError(index, `${label} vazio`)
  if (trimmed.length > max) {
    throw new OperationError(index, `${label} passa de ${max} caracteres`)
  }
  return trimmed
}

/**
 * Aplica as operações em ordem a uma cópia do rascunho, tudo ou nada (MCPS-20,
 * MCPS-22). Ids de aba, widget e filtro podem ser `ref` declaradas por uma
 * operação anterior da mesma chamada.
 */
export function applyOperations(
  source: DashboardDraft,
  operations: DashboardOperation[],
  context: OperationContext,
): AppliedOperations {
  const draft: DashboardDraft = structuredClone(source)
  const changes: string[] = []
  const refs = new Map<
    string,
    { kind: 'tab' | 'widget' | 'filter'; id: string }
  >()
  /** widgetId → índice da última operação que definiu a consulta. */
  const queryOps = new Map<string, number>()
  /** filterId → índice da última operação que definiu a consulta das opções. */
  const filterQueryOps = new Map<string, number>()

  const declare = (
    index: number,
    ref: string | undefined,
    kind: 'tab' | 'widget' | 'filter',
    id: string,
  ) => {
    if (ref === undefined) return
    if (refs.has(ref)) throw new OperationError(index, `ref "${ref}" repetida`)
    refs.set(ref, { kind, id })
  }
  const resolve = (
    value: string,
    kind: 'tab' | 'widget' | 'filter',
  ): string => {
    const ref = refs.get(value)
    return ref && ref.kind === kind ? ref.id : value
  }
  const findTab = (index: number, value: string): DraftTab => {
    const id = resolve(value, 'tab')
    const tab = draft.tabs.find((item) => item.id === id)
    if (!tab) throw new OperationError(index, `aba ${value} não existe`)
    return tab
  }
  const findWidget = (
    index: number,
    value: string,
  ): { tab: DraftTab; widget: DraftWidget } => {
    const id = resolve(value, 'widget')
    for (const tab of draft.tabs) {
      const widget = tab.widgets.find((item) => item.id === id)
      if (widget) return { tab, widget }
    }
    throw new OperationError(index, `widget ${value} não existe`)
  }
  const findFilter = (index: number, value: string): DashboardFilter => {
    const id = resolve(value, 'filter')
    const filter = draft.filters.find((item) => item.id === id)
    if (!filter) throw new OperationError(index, `filtro ${value} não existe`)
    return filter
  }
  /** `crossFilter.filterId` pode citar a ref de um filtro criado nesta chamada. */
  const resolveConfig = (
    config: Record<string, unknown>,
  ): Record<string, unknown> => {
    const cross = config.crossFilter
    if (typeof cross !== 'object' || cross === null) return config
    const filterId = (cross as { filterId?: unknown }).filterId
    if (typeof filterId !== 'string') return config
    return {
      ...config,
      crossFilter: { ...cross, filterId: resolve(filterId, 'filter') },
    }
  }
  const checkConfig = (
    index: number,
    visualization: WidgetVisualization,
    config: Record<string, unknown>,
  ): Record<string, unknown> => {
    const parsed = widgetConfigSchema(visualization).safeParse(config)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      const where = issue?.path.length
        ? ` em config.${issue.path.join('.')}`
        : ''
      throw new OperationError(
        index,
        `config inválido para ${visualization}${where}: ${issue?.message ?? MESSAGES.invalidWidgetConfig}`,
      )
    }
    return config
  }
  const checkLayout = (
    index: number,
    layout: WidgetLayoutDto,
  ): WidgetLayoutDto => {
    const parsed = widgetLayoutSchema.safeParse(layout)
    if (!parsed.success) {
      throw new OperationError(
        index,
        'layout inválido: x >= 0, y >= 0, 2 <= w <= 12, h >= 2 e x + w <= 12',
      )
    }
    return parsed.data
  }
  const place = (tab: DraftTab, except?: string): WidgetLayoutDto =>
    placeWidget(
      tab.widgets
        .filter((item) => item.id !== except)
        .map((item) => item.layout),
      {},
    )
  const checkFilter = (
    index: number,
    filter: DashboardFilter,
  ): DashboardFilter => {
    const parsed = dashboardFilterSchema.safeParse(filter)
    if (!parsed.success) {
      const issue = parsed.error.issues[0]
      throw new OperationError(
        index,
        `filtro inválido${issue?.path.length ? ` em ${issue.path.join('.')}` : ''}: ${issue?.message ?? MESSAGES.validationError}`,
      )
    }
    return parsed.data
  }
  const assertBankWidget = (
    index: number,
    widget: DraftWidget,
    what: string,
  ) => {
    if (widget.mcpCall) {
      throw new OperationError(
        index,
        `o widget ${widget.id} usa uma fonte MCP; pelo MCP do NinBI só se muda o título, a posição ou se remove (${what} não)`,
      )
    }
  }

  operations.forEach((operation, index) => {
    switch (operation.type) {
      case 'rename_dashboard': {
        draft.name = text(
          operation.name,
          DASHBOARD_NAME_MAX,
          'nome do dashboard',
          index,
        )
        changes.push(MESSAGES.assistantDashboardRenamed(draft.name))
        break
      }
      case 'set_refresh_interval': {
        draft.refreshIntervalSec = operation.seconds
        changes.push(`Atualização automática: ${operation.seconds} s`)
        break
      }
      case 'set_connection': {
        if (
          operation.connectionId !== null &&
          !context.connectionExists(operation.connectionId)
        ) {
          throw new OperationError(
            index,
            `conexão ${operation.connectionId} não existe`,
          )
        }
        draft.connectionId = operation.connectionId
        // As consultas existentes passam a rodar na nova conexão: todas são revalidadas.
        for (const tab of draft.tabs) {
          for (const widget of tab.widgets) {
            if (widget.cypher !== null && !queryOps.has(widget.id))
              queryOps.set(widget.id, index)
          }
        }
        changes.push('Conexão do dashboard alterada')
        break
      }
      case 'create_tab': {
        const tab: DraftTab = {
          id: context.newId(),
          name: text(operation.name, TAB_NAME_MAX, 'nome da aba', index),
          widgets: [],
        }
        declare(index, operation.ref, 'tab', tab.id)
        draft.tabs.push(tab)
        changes.push(MESSAGES.assistantTabCreated(tab.name))
        break
      }
      case 'rename_tab': {
        const tab = findTab(index, operation.tabId)
        const from = tab.name
        tab.name = text(operation.name, TAB_NAME_MAX, 'nome da aba', index)
        changes.push(MESSAGES.assistantTabRenamed(from, tab.name))
        break
      }
      case 'remove_tab': {
        const tab = findTab(index, operation.tabId)
        if (draft.tabs.length === 1) {
          throw new OperationError(
            index,
            'o dashboard precisa de ao menos uma aba',
          )
        }
        draft.tabs = draft.tabs.filter((item) => item.id !== tab.id)
        for (const widget of tab.widgets) queryOps.delete(widget.id)
        changes.push(MESSAGES.assistantTabRemoved(tab.name))
        break
      }
      case 'create_widget': {
        const tab = findTab(index, operation.tabId)
        const config = checkConfig(
          index,
          operation.visualization,
          resolveConfig(operation.config ?? {}),
        )
        const query = text(operation.query, 20_000, 'consulta', index)
        const widget: DraftWidget = {
          id: context.newId(),
          title: text(operation.title, TITLE_MAX, 'título', index),
          cypher: query,
          visualization: operation.visualization,
          config,
          layout: operation.layout
            ? checkLayout(index, operation.layout)
            : place(tab),
        }
        declare(index, operation.ref, 'widget', widget.id)
        tab.widgets.push(widget)
        queryOps.set(widget.id, index)
        changes.push(MESSAGES.assistantWidgetCreated(widget.title))
        break
      }
      case 'update_widget': {
        const { widget } = findWidget(index, operation.widgetId)
        if (operation.query !== undefined)
          assertBankWidget(index, widget, 'consulta')
        if (operation.visualization !== undefined)
          assertBankWidget(index, widget, 'visualização')
        if (operation.config !== undefined)
          assertBankWidget(index, widget, 'config')
        if (operation.title !== undefined) {
          widget.title = text(operation.title, TITLE_MAX, 'título', index)
        }
        if (
          operation.visualization !== undefined ||
          operation.config !== undefined
        ) {
          const visualization = operation.visualization ?? widget.visualization
          const config = resolveConfig(operation.config ?? widget.config)
          if (
            operation.config === undefined &&
            !widgetConfigSchema(visualization).safeParse(config).success
          ) {
            throw new OperationError(
              index,
              `ao trocar a visualização para ${visualization}, informe o config dela`,
            )
          }
          widget.config = checkConfig(index, visualization, config)
          widget.visualization = visualization
        }
        if (operation.query !== undefined) {
          widget.cypher = text(operation.query, 20_000, 'consulta', index)
          queryOps.set(widget.id, index)
        }
        changes.push(MESSAGES.assistantWidgetUpdated(widget.title))
        break
      }
      case 'move_widget': {
        const found = findWidget(index, operation.widgetId)
        let tab = found.tab
        if (operation.tabId !== undefined) {
          const target = findTab(index, operation.tabId)
          if (target.id !== tab.id) {
            tab.widgets = tab.widgets.filter(
              (item) => item.id !== found.widget.id,
            )
            target.widgets.push(found.widget)
            tab = target
            if (!operation.layout)
              found.widget.layout = place(tab, found.widget.id)
          }
        }
        if (operation.layout)
          found.widget.layout = checkLayout(index, operation.layout)
        changes.push(MESSAGES.assistantWidgetMoved(found.widget.title))
        break
      }
      case 'remove_widget': {
        const { tab, widget } = findWidget(index, operation.widgetId)
        tab.widgets = tab.widgets.filter((item) => item.id !== widget.id)
        queryOps.delete(widget.id)
        changes.push(MESSAGES.assistantWidgetRemoved(widget.title))
        break
      }
      case 'create_filter': {
        const filter = checkFilter(index, {
          id: context.newId(),
          label: operation.label,
          parameter: operation.parameter,
          type: operation.filterType,
          options: operation.options ?? null,
          defaultValue: operation.defaultValue ?? null,
        } as DashboardFilter)
        declare(index, operation.ref, 'filter', filter.id)
        draft.filters.push(filter)
        if (filter.options?.source === 'QUERY')
          filterQueryOps.set(filter.id, index)
        changes.push(MESSAGES.assistantFilterCreated(filter.label))
        break
      }
      case 'update_filter': {
        const current = findFilter(index, operation.filterId)
        const next = checkFilter(index, {
          ...current,
          ...(operation.label !== undefined ? { label: operation.label } : {}),
          ...(operation.parameter !== undefined
            ? { parameter: operation.parameter }
            : {}),
          ...(operation.filterType !== undefined
            ? { type: operation.filterType }
            : {}),
          ...(operation.options !== undefined
            ? { options: operation.options }
            : {}),
          ...(operation.defaultValue !== undefined
            ? { defaultValue: operation.defaultValue }
            : {}),
        } as DashboardFilter)
        draft.filters = draft.filters.map((item) =>
          item.id === current.id ? next : item,
        )
        if (
          operation.options !== undefined &&
          next.options?.source === 'QUERY'
        ) {
          filterQueryOps.set(next.id, index)
        }
        changes.push(MESSAGES.assistantFilterUpdated(next.label))
        break
      }
      case 'remove_filter': {
        const filter = findFilter(index, operation.filterId)
        draft.filters = draft.filters.filter((item) => item.id !== filter.id)
        filterQueryOps.delete(filter.id)
        // Quem filtrava por clique nesse filtro deixa de filtrar.
        for (const tab of draft.tabs) {
          for (const widget of tab.widgets) {
            const cross = widget.config.crossFilter as
              | { filterId?: string }
              | undefined
            if (cross?.filterId === filter.id) {
              const { crossFilter: _removed, ...rest } = widget.config
              widget.config = rest
            }
          }
        }
        changes.push(MESSAGES.assistantFilterRemoved(filter.label))
        break
      }
    }
  })

  // Somente leitura no idioma da conexão final (MCPS-22).
  for (const [widgetId, index] of queryOps) {
    const widget = draft.tabs
      .flatMap((tab) => tab.widgets)
      .find((item) => item.id === widgetId)
    if (!widget || widget.cypher === null) continue
    if (draft.connectionId === null) {
      throw new OperationError(
        index,
        'o dashboard não tem conexão de banco; use set_connection antes',
      )
    }
    const refused = context.validateQuery(draft.connectionId, widget.cypher)
    if (refused) throw new OperationError(index, refused)
  }
  for (const [filterId, index] of filterQueryOps) {
    const filter = draft.filters.find((item) => item.id === filterId)
    if (filter?.options?.source !== 'QUERY' || !filter.options.cypher) continue
    if (draft.connectionId === null) {
      throw new OperationError(
        index,
        'o dashboard não tem conexão de banco; use set_connection antes',
      )
    }
    const refused = context.validateQuery(
      draft.connectionId,
      filter.options.cypher,
    )
    if (refused) throw new OperationError(index, refused)
  }

  const parsed = dashboardSaveSchema.safeParse(draft)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new OperationError(
      operations.length - 1,
      `${issue?.message ?? MESSAGES.validationError}${issue?.path.length ? ` (${issue.path.join('.')})` : ''}`,
    )
  }
  return {
    input: parsed.data as DashboardSaveInput,
    changes,
    probeWidgetIds: [...queryOps.keys()].filter((id) =>
      draft.tabs.some((tab) => tab.widgets.some((widget) => widget.id === id)),
    ),
  }
}

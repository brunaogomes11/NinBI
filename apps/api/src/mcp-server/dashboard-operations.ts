import {
  type DashboardDto,
  type DashboardFilter,
  type DashboardOperation,
  type DashboardSaveInput,
  dashboardFilterSchema,
  dashboardSaveSchema,
  emptyFilterValue,
  type FilterType,
  GRID_COLUMNS,
  type McpCall,
  MESSAGES,
  type WidgetLayoutDto,
  type WidgetVisualization,
  widgetConfigSchema,
  widgetLayoutSchema,
} from '@ninbi/contracts'
import { placeWidget, pushDown } from '../assistant/widget-placement'
import {
  type BoxRequest,
  boxLabel,
  requestedBox,
  sizeConflict,
  type WidgetBox,
} from './widget-sizing'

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
  /** Widgets criados ou movidos: a resposta informa o tamanho e o layout finais. */
  placedWidgetIds: string[]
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
const QUERY_MAX = 20_000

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

type RefKind = 'tab' | 'widget' | 'filter'
type OperationOf<T extends DashboardOperation['type']> = Extract<
  DashboardOperation,
  { type: T }
>
type Handlers = {
  [T in DashboardOperation['type']]: (
    editor: DraftEditor,
    operation: OperationOf<T>,
    index: number,
  ) => void
}

const NO_CONNECTION =
  'o dashboard não tem conexão de banco; use set_connection antes'

function issueText(
  issue: { path: PropertyKey[]; message: string } | undefined,
) {
  return issue?.path.length ? ` em ${issue.path.join('.')}` : ''
}

/** Estado de uma chamada: o rascunho, as refs e o que precisa revalidar no fim. */
class DraftEditor {
  readonly changes: string[] = []
  private readonly refs = new Map<string, { kind: RefKind; id: string }>()
  /** widgetId → índice da última operação que definiu ou moveu a consulta. */
  readonly queryOps = new Map<string, number>()
  /** filterId → índice da última operação que definiu ou moveu a consulta das opções. */
  readonly filterQueryOps = new Map<string, number>()
  /** widgetId → índice da última operação que criou ou moveu o widget. */
  readonly layoutOps = new Map<string, number>()

  constructor(
    readonly draft: DashboardDraft,
    readonly context: OperationContext,
  ) {}

  declare(index: number, ref: string | undefined, kind: RefKind, id: string) {
    if (ref === undefined) return
    if (this.refs.has(ref)) {
      throw new OperationError(index, `ref "${ref}" repetida`)
    }
    this.refs.set(ref, { kind, id })
  }

  resolve(value: string, kind: RefKind): string {
    const ref = this.refs.get(value)
    return ref && ref.kind === kind ? ref.id : value
  }

  findTab(index: number, value: string): DraftTab {
    const id = this.resolve(value, 'tab')
    const tab = this.draft.tabs.find((item) => item.id === id)
    if (!tab) throw new OperationError(index, `aba ${value} não existe`)
    return tab
  }

  findWidget(index: number, value: string) {
    const id = this.resolve(value, 'widget')
    for (const tab of this.draft.tabs) {
      const widget = tab.widgets.find((item) => item.id === id)
      if (widget) return { tab, widget }
    }
    throw new OperationError(index, `widget ${value} não existe`)
  }

  findFilter(index: number, value: string): DashboardFilter {
    const id = this.resolve(value, 'filter')
    const filter = this.draft.filters.find((item) => item.id === id)
    if (!filter) throw new OperationError(index, `filtro ${value} não existe`)
    return filter
  }

  /** `crossFilter.filterId` pode citar a ref de um filtro criado nesta chamada. */
  resolveConfig(config: Record<string, unknown>): Record<string, unknown> {
    const cross = config.crossFilter
    if (typeof cross !== 'object' || cross === null) return config
    const filterId = (cross as { filterId?: unknown }).filterId
    if (typeof filterId !== 'string') return config
    return {
      ...config,
      crossFilter: { ...cross, filterId: this.resolve(filterId, 'filter') },
    }
  }

  /** Todas as consultas e opções por consulta passam a ser revalidadas na conexão final. */
  revalidateAll(index: number) {
    for (const widget of this.draft.tabs.flatMap((tab) => tab.widgets)) {
      if (widget.cypher !== null && !this.queryOps.has(widget.id)) {
        this.queryOps.set(widget.id, index)
      }
    }
    for (const filter of this.draft.filters) {
      if (
        filter.options?.source === 'QUERY' &&
        !this.filterQueryOps.has(filter.id)
      ) {
        this.filterQueryOps.set(filter.id, index)
      }
    }
  }
}

function checkConfig(
  index: number,
  visualization: WidgetVisualization,
  config: Record<string, unknown>,
): Record<string, unknown> {
  const parsed = widgetConfigSchema(visualization).safeParse(config)
  if (parsed.success) return config
  const issue = parsed.error.issues[0]
  const where = issue?.path.length ? ` em config.${issue.path.join('.')}` : ''
  throw new OperationError(
    index,
    `config inválido para ${visualization}${where}: ${issue?.message ?? MESSAGES.invalidWidgetConfig}`,
  )
}

function checkLayout(index: number, layout: WidgetLayoutDto): WidgetLayoutDto {
  const parsed = widgetLayoutSchema.safeParse(layout)
  if (parsed.success) return parsed.data
  throw new OperationError(
    index,
    `layout inválido: x >= 0, y >= 0 e x + w <= 12; o tamanho do widget é ${boxLabel(layout)}`,
  )
}

/** A medida pedida na operação, ou a recusa quando `size` e w/h discordam. */
function boxOf(
  index: number,
  operation: {
    size?: BoxRequest['size']
    layout?: { w?: number; h?: number; size?: unknown }
  },
  current: WidgetBox | null,
): WidgetBox {
  if (operation.layout?.size !== undefined) {
    throw new OperationError(
      index,
      'size não vai dentro de layout: informe size na própria operação, ao lado de layout',
    )
  }
  const request = {
    size: operation.size,
    w: operation.layout?.w,
    h: operation.layout?.h,
  }
  const conflict = sizeConflict(request)
  if (conflict) throw new OperationError(index, conflict)
  return requestedBox(request, current)
}

const layoutsBut = (tab: DraftTab, widgetId: string) =>
  tab.widgets.filter((item) => item.id !== widgetId).map((item) => item.layout)

/**
 * Onde fica o widget movido: na posição pedida; sem ela, no fim da aba nova, ou
 * onde já estava, descendo se a medida nova bater em outro widget.
 */
function movedLayout(
  index: number,
  operation: OperationOf<'move_widget'>,
  widget: DraftWidget,
  target: DraftTab,
  changedTab: boolean,
): WidgetLayoutDto {
  const current = widget.layout
  const box = boxOf(index, operation, current)
  const { layout } = operation
  if (layout) {
    return checkLayout(index, { x: layout.x, y: layout.y, ...box })
  }
  const others = layoutsBut(target, widget.id)
  if (changedTab) {
    // `placeWidget` acha o fim da aba; a medida é a do widget, sem limites dele.
    const end = placeWidget(others, { x: 0 })
    return pushDown(others, { x: 0, y: end.y, ...box })
  }
  if (box.w === current.w && box.h === current.h) return current
  const x = Math.min(current.x, GRID_COLUMNS - box.w)
  return pushDown(others, { x, y: current.y, ...box })
}

function checkFilter(index: number, filter: DashboardFilter): DashboardFilter {
  const parsed = dashboardFilterSchema.safeParse(filter)
  if (parsed.success) return parsed.data
  const issue = parsed.error.issues[0]
  throw new OperationError(
    index,
    `filtro inválido${issueText(issue)}: ${issue?.message ?? MESSAGES.validationError}`,
  )
}

function assertBankWidget(index: number, widget: DraftWidget, what: string) {
  if (!widget.mcpCall) return
  throw new OperationError(
    index,
    `o widget ${widget.id} usa uma fonte MCP; pelo MCP do NinBI só se muda o título, a posição ou se remove (${what} não)`,
  )
}

function definedOnly<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as Partial<T>
}

function updateWidgetLook(
  editor: DraftEditor,
  widget: DraftWidget,
  operation: OperationOf<'update_widget'>,
  index: number,
) {
  if (operation.visualization === undefined && operation.config === undefined)
    return
  const visualization = operation.visualization ?? widget.visualization
  const config = editor.resolveConfig(operation.config ?? widget.config)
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

const HANDLERS: Handlers = {
  rename_dashboard(editor, operation, index) {
    editor.draft.name = text(
      operation.name,
      DASHBOARD_NAME_MAX,
      'nome do dashboard',
      index,
    )
    editor.changes.push(MESSAGES.assistantDashboardRenamed(editor.draft.name))
  },
  set_refresh_interval(editor, operation) {
    editor.draft.refreshIntervalSec = operation.seconds
    editor.changes.push(`Atualização automática: ${operation.seconds} s`)
  },
  set_connection(editor, operation, index) {
    const { connectionId } = operation
    if (
      connectionId !== null &&
      !editor.context.connectionExists(connectionId)
    ) {
      throw new OperationError(index, `conexão ${connectionId} não existe`)
    }
    editor.draft.connectionId = connectionId
    // As consultas e as opções por consulta passam a rodar na nova conexão.
    editor.revalidateAll(index)
    editor.changes.push('Conexão do dashboard alterada')
  },
  create_tab(editor, operation, index) {
    const tab: DraftTab = {
      id: editor.context.newId(),
      name: text(operation.name, TAB_NAME_MAX, 'nome da aba', index),
      widgets: [],
    }
    editor.declare(index, operation.ref, 'tab', tab.id)
    editor.draft.tabs.push(tab)
    editor.changes.push(MESSAGES.assistantTabCreated(tab.name))
  },
  rename_tab(editor, operation, index) {
    const tab = editor.findTab(index, operation.tabId)
    const from = tab.name
    tab.name = text(operation.name, TAB_NAME_MAX, 'nome da aba', index)
    editor.changes.push(MESSAGES.assistantTabRenamed(from, tab.name))
  },
  remove_tab(editor, operation, index) {
    const tab = editor.findTab(index, operation.tabId)
    if (editor.draft.tabs.length === 1) {
      throw new OperationError(index, 'o dashboard precisa de ao menos uma aba')
    }
    editor.draft.tabs = editor.draft.tabs.filter((item) => item.id !== tab.id)
    for (const widget of tab.widgets) editor.queryOps.delete(widget.id)
    editor.changes.push(MESSAGES.assistantTabRemoved(tab.name))
  },
  create_widget(editor, operation, index) {
    const tab = editor.findTab(index, operation.tabId)
    const config = checkConfig(
      index,
      operation.visualization,
      editor.resolveConfig(operation.config ?? {}),
    )
    const box = boxOf(index, operation, null)
    const widget: DraftWidget = {
      id: editor.context.newId(),
      title: text(operation.title, TITLE_MAX, 'título', index),
      cypher: text(operation.query, QUERY_MAX, 'consulta', index),
      visualization: operation.visualization,
      config,
      layout: operation.layout
        ? checkLayout(index, {
            x: operation.layout.x,
            y: operation.layout.y,
            ...box,
          })
        : placeWidget(
            tab.widgets.map((item) => item.layout),
            box,
          ),
    }
    editor.declare(index, operation.ref, 'widget', widget.id)
    tab.widgets.push(widget)
    editor.queryOps.set(widget.id, index)
    editor.layoutOps.set(widget.id, index)
    editor.changes.push(MESSAGES.assistantWidgetCreated(widget.title))
  },
  update_widget(editor, operation, index) {
    if (operation.size !== undefined || operation.layout !== undefined) {
      throw new OperationError(
        index,
        'update_widget não muda o tamanho nem a posição: use move_widget com size ou layout',
      )
    }
    const { widget } = editor.findWidget(index, operation.widgetId)
    for (const [field, what] of [
      ['query', 'consulta'],
      ['visualization', 'visualização'],
      ['config', 'config'],
    ] as const) {
      if (operation[field] !== undefined) assertBankWidget(index, widget, what)
    }
    if (operation.title !== undefined) {
      widget.title = text(operation.title, TITLE_MAX, 'título', index)
    }
    updateWidgetLook(editor, widget, operation, index)
    if (operation.query !== undefined) {
      widget.cypher = text(operation.query, QUERY_MAX, 'consulta', index)
      editor.queryOps.set(widget.id, index)
    }
    editor.changes.push(MESSAGES.assistantWidgetUpdated(widget.title))
  },
  move_widget(editor, operation, index) {
    const { tab, widget } = editor.findWidget(index, operation.widgetId)
    const target =
      operation.tabId === undefined
        ? tab
        : editor.findTab(index, operation.tabId)
    const changedTab = target.id !== tab.id
    widget.layout = movedLayout(index, operation, widget, target, changedTab)
    if (changedTab) {
      tab.widgets = tab.widgets.filter((item) => item.id !== widget.id)
      target.widgets.push(widget)
    }
    editor.layoutOps.set(widget.id, index)
    editor.changes.push(MESSAGES.assistantWidgetMoved(widget.title))
  },
  remove_widget(editor, operation, index) {
    const { tab, widget } = editor.findWidget(index, operation.widgetId)
    tab.widgets = tab.widgets.filter((item) => item.id !== widget.id)
    editor.queryOps.delete(widget.id)
    editor.changes.push(MESSAGES.assistantWidgetRemoved(widget.title))
  },
  create_filter(editor, operation, index) {
    const filter = checkFilter(index, {
      id: editor.context.newId(),
      label: operation.label,
      parameter: operation.parameter,
      type: operation.filterType,
      options: operation.options ?? null,
      defaultValue:
        operation.defaultValue ??
        // Tipo inválido dá nulo aqui e é recusado logo abaixo, em checkFilter.
        emptyFilterValue(operation.filterType as FilterType),
    } as DashboardFilter)
    editor.declare(index, operation.ref, 'filter', filter.id)
    editor.draft.filters.push(filter)
    if (filter.options?.source === 'QUERY') {
      editor.filterQueryOps.set(filter.id, index)
    }
    editor.changes.push(MESSAGES.assistantFilterCreated(filter.label))
  },
  update_filter(editor, operation, index) {
    const current = editor.findFilter(index, operation.filterId)
    const type = operation.filterType ?? current.type
    // Trocar o tipo sem dar valor padrão zera o padrão: o antigo não serve ao tipo novo.
    const defaultValue =
      operation.defaultValue ??
      (type === current.type ? undefined : emptyFilterValue(type as FilterType))
    const next = checkFilter(index, {
      ...current,
      ...definedOnly({
        label: operation.label,
        parameter: operation.parameter,
        type,
        options: operation.options,
        defaultValue,
      }),
    } as DashboardFilter)
    editor.draft.filters = editor.draft.filters.map((item) =>
      item.id === current.id ? next : item,
    )
    if (operation.options !== undefined && next.options?.source === 'QUERY') {
      editor.filterQueryOps.set(next.id, index)
    }
    editor.changes.push(MESSAGES.assistantFilterUpdated(next.label))
  },
  remove_filter(editor, operation, index) {
    const filter = editor.findFilter(index, operation.filterId)
    editor.draft.filters = editor.draft.filters.filter(
      (item) => item.id !== filter.id,
    )
    editor.filterQueryOps.delete(filter.id)
    // Quem filtrava por clique nesse filtro deixa de filtrar.
    for (const widget of editor.draft.tabs.flatMap((tab) => tab.widgets)) {
      const cross = widget.config.crossFilter as
        | { filterId?: string }
        | undefined
      if (cross?.filterId === filter.id) {
        const { crossFilter: _removed, ...rest } = widget.config
        widget.config = rest
      }
    }
    editor.changes.push(MESSAGES.assistantFilterRemoved(filter.label))
  },
}

function runHandler(
  editor: DraftEditor,
  operation: DashboardOperation,
  index: number,
) {
  const handler = HANDLERS[operation.type] as (
    editor: DraftEditor,
    operation: DashboardOperation,
    index: number,
  ) => void
  handler(editor, operation, index)
}

function assertReadOnly(editor: DraftEditor, query: string, index: number) {
  const { connectionId } = editor.draft
  if (connectionId === null) throw new OperationError(index, NO_CONNECTION)
  const refused = editor.context.validateQuery(connectionId, query)
  if (refused) throw new OperationError(index, refused)
}

/** Somente leitura no idioma da conexão final (MCPS-22). */
function validateQueries(editor: DraftEditor) {
  const widgets = editor.draft.tabs.flatMap((tab) => tab.widgets)
  for (const [widgetId, index] of editor.queryOps) {
    const widget = widgets.find((item) => item.id === widgetId)
    if (widget?.cypher) assertReadOnly(editor, widget.cypher, index)
  }
  for (const [filterId, index] of editor.filterQueryOps) {
    const filter = editor.draft.filters.find((item) => item.id === filterId)
    if (filter?.options?.source === 'QUERY' && filter.options.cypher) {
      assertReadOnly(editor, filter.options.cypher, index)
    }
  }
}

/**
 * Aplica as operações em ordem a uma cópia do rascunho, tudo ou nada (MCPS-20,
 * MCPS-22). Ids de aba, widget e filtro podem ser `ref` declaradas por uma
 * operação anterior da mesma chamada.
 */
function overlaps(a: WidgetLayoutDto, b: WidgetLayoutDto): boolean {
  return (
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  )
}

/**
 * Recusa widget posto em cima de outro na mesma aba. Confere no fim da chamada, para que trocar
 * dois widgets de lugar em duas operações funcione, e só os widgets que esta chamada posicionou:
 * sobreposição antiga do dashboard não trava edição que não mexe nela.
 */
function assertNoOverlap(editor: DraftEditor) {
  for (const tab of editor.draft.tabs) {
    for (const widget of tab.widgets) {
      const index = editor.layoutOps.get(widget.id)
      if (index === undefined) continue
      const hit = tab.widgets.find(
        (other) =>
          other.id !== widget.id && overlaps(widget.layout, other.layout),
      )
      if (hit) {
        throw new OperationError(
          index,
          `layout sobrepõe o widget "${hit.title}" na aba "${tab.name}" (este widget ficou no tamanho ${boxLabel(widget.layout)}); escolha x/y livres ou omita layout para o NinBI posicionar`,
        )
      }
    }
  }
}

export function applyOperations(
  source: DashboardDraft,
  operations: DashboardOperation[],
  context: OperationContext,
): AppliedOperations {
  const editor = new DraftEditor(structuredClone(source), context)
  operations.forEach((operation, index) => {
    runHandler(editor, operation, index)
  })
  validateQueries(editor)
  assertNoOverlap(editor)

  const { draft } = editor
  const parsed = dashboardSaveSchema.safeParse(draft)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new OperationError(
      operations.length - 1,
      `${issue?.message ?? MESSAGES.validationError}${issue?.path.length ? ` (${issue.path.join('.')})` : ''}`,
    )
  }
  const widgetIds = new Set(
    draft.tabs.flatMap((tab) => tab.widgets.map((widget) => widget.id)),
  )
  return {
    input: parsed.data as DashboardSaveInput,
    changes: editor.changes,
    probeWidgetIds: [...editor.queryOps.keys()].filter((id) =>
      widgetIds.has(id),
    ),
    placedWidgetIds: [...editor.layoutOps.keys()].filter((id) =>
      widgetIds.has(id),
    ),
  }
}

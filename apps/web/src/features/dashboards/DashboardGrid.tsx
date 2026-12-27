import {
  GRID_COLUMNS,
  MESSAGES,
  type WidgetDto,
  type WidgetLayout,
  type WidgetSize,
} from '@ninbi/contracts'
import { Plus } from 'lucide-react'
import { useMemo } from 'react'
import ReactGridLayout, {
  type Layout,
  type LayoutItem,
} from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import { Button } from '@/components/ui/button'
import type { AiGenerationState } from '@/features/ai/useAiGenerations'
import type { WidgetEditSource } from '@/features/widgets/useWidgetResult'
import {
  DRAG_HANDLE_CLASS,
  WidgetCard,
  type WidgetCardEdit,
} from '@/features/widgets/WidgetCard'
import { displayLayout, gridTier, type MoveDirection } from './grid-layout'
import { useContainerWidth } from './useContainerWidth'
import { useSwapDrag } from './useSwapDrag'

const ROW_HEIGHT = 80
const MARGIN = [16, 16] as const

function toLayoutItem({ i, ...layout }: LayoutItem): LayoutItem {
  return { i, ...layout, minW: 2, minH: 2, maxW: GRID_COLUMNS }
}

const layoutsById = (layout: Layout): Record<string, WidgetLayout> =>
  Object.fromEntries(layout.map(({ i, x, y, w, h }) => [i, { x, y, w, h }]))

/** Ações de edição da grade: presentes só em modo de edição. */
export interface GridEdit extends WidgetEditSource {
  onLayoutChange: (layouts: Record<string, WidgetLayout>) => void
  onResizeWidget: (widgetId: string, size: WidgetSize) => void
  onMoveWidget: (widgetId: string, direction: MoveDirection) => void
  onAddWidget: () => void
  onEditWidget: (widgetId: string) => void
  onRemoveWidget: (widgetId: string) => void
  /** Presente só para quem pode usar a IA (`ai.use`). */
  ai?: GridAi
}

/** A IA dos widgets da grade: um estado e um pedido por widget. */
export interface GridAi {
  available: boolean
  busy?: boolean
  stateOf: (widgetId: string) => AiGenerationState
  start: (widgetId: string, prompt: string) => void
  cancel: (widgetId: string) => void
}

/** Os controles que o card recebe em edição; mover pelas setas só onde se arrasta. */
function cardEdit(
  edit: GridEdit,
  widget: WidgetDto,
  movable: boolean,
): WidgetCardEdit {
  return {
    connectionId: edit.connectionId,
    language: edit.language,
    onEdit: () => edit.onEditWidget(widget.id),
    onRemove: () => edit.onRemoveWidget(widget.id),
    onResize: (size) => edit.onResizeWidget(widget.id, size),
    onMove: movable
      ? (direction) => edit.onMoveWidget(widget.id, direction)
      : undefined,
    ai:
      !widget.mcpCall && edit.ai
        ? {
            available: edit.ai.available,
            busy: edit.ai.busy,
            state: edit.ai.stateOf(widget.id),
            onStart: (prompt) => edit.ai?.start(widget.id, prompt),
            onCancel: () => edit.ai?.cancel(widget.id),
          }
        : undefined,
  }
}

/** Os widgets de uma aba numa grade de 12 colunas; arrastar e trocar o tamanho só em edição (GRID-04). */
export function DashboardGrid({
  dashboardId,
  version,
  widgets,
  edit,
}: {
  dashboardId: string
  version: number
  widgets: WidgetDto[]
  /** Presente só em edição: os widgets executam o Cypher e a conexão do rascunho. */
  edit?: GridEdit
}) {
  const { ref, width } = useContainerWidth()
  // Abaixo de 900 px o arranjo pode ser só de exibição: não se arrasta nem se grava (TAM-19).
  const tier = gridTier(width, Boolean(edit))
  const movable = Boolean(edit) && tier === 'wide'
  const layout = displayLayout(
    widgets.map((widget) => ({ id: widget.id, ...widget.layout })),
    tier,
  ).map(({ id, ...item }) => toLayoutItem({ i: id, ...item }))
  const swap = useSwapDrag(width)
  // Os cards não são redesenhados a cada movimento do ponteiro.
  const cards = useMemo(
    () =>
      widgets.map((widget) => (
        <WidgetCard
          key={widget.id}
          dashboardId={dashboardId}
          version={version}
          widget={widget}
          edit={edit && cardEdit(edit, widget, movable)}
        />
      )),
    [dashboardId, version, widgets, edit, movable],
  )

  return (
    <div ref={ref} className="flex w-full flex-col gap-3">
      {edit && (
        <div>
          <Button type="button" variant="outline" onClick={edit.onAddWidget}>
            <Plus aria-hidden="true" />
            {MESSAGES.newWidget}
          </Button>
        </div>
      )}
      {widgets.length === 0 ? (
        <p className="py-12 text-center text-muted-foreground text-sm">
          {MESSAGES.tabEmpty}
        </p>
      ) : (
        <ReactGridLayout
          className="dashboard-widget-grid"
          width={width}
          layout={layout}
          gridConfig={{
            cols: GRID_COLUMNS,
            rowHeight: ROW_HEIGHT,
            margin: MARGIN,
            containerPadding: [0, 0],
            maxRows: Number.POSITIVE_INFINITY,
          }}
          dragConfig={{
            enabled: movable,
            bounded: false,
            threshold: 3,
            handle: `.${DRAG_HANDLE_CLASS}`,
          }}
          resizeConfig={{ enabled: false, handles: [] }}
          compactor={swap.compactor}
          positionStrategy={swap.positionStrategy}
          onDragStart={swap.onDragStart}
          onDrag={swap.onDrag}
          onDragStop={(layout) => {
            swap.onDragStop()
            // A biblioteca nem sempre percebe a mudança num arrasto de um só passo.
            edit?.onLayoutChange(layoutsById(layout))
          }}
          onLayoutChange={(layout) =>
            tier === 'wide' && edit?.onLayoutChange(layoutsById(layout))
          }
        >
          {widgets.map((widget, index) => (
            <div key={widget.id}>{cards[index]}</div>
          ))}
        </ReactGridLayout>
      )}
    </div>
  )
}

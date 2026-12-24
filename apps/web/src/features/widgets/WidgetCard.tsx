import {
  exactSize,
  MESSAGES,
  sizeOfLayout,
  WIDGET_SIZE_ORDER,
  type WidgetDto,
  type WidgetSize,
} from '@ninbi/contracts'
import { MoreHorizontal } from 'lucide-react'
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { AskAiPanel } from '@/features/ai/AskAiPanel'
import type { AiGenerationState } from '@/features/ai/useAiGenerations'
import type { MoveDirection } from '@/features/dashboards/grid-layout'
import { WidgetExportMenu } from '@/features/export/WidgetExportMenu'
import { formatClock } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ResultTable } from './ResultTable'
import { useCardDensity } from './useCardDensity'
import {
  hasWidgetQuery,
  useWidgetResult,
  type WidgetEditSource,
} from './useWidgetResult'
import { WidgetMessage, WidgetNote } from './WidgetMessage'
import { WidgetVisualization } from './WidgetVisualization'

/** Classe da alça de arrasto do widget na grade: só o título arrasta (GRID-02). */
export const DRAG_HANDLE_CLASS = 'widget-drag-handle'

export interface WidgetCardProps {
  dashboardId: string
  version: number
  widget: WidgetDto
  /** Presente só em edição: o resultado vem do Cypher e da conexão do rascunho. */
  edit?: WidgetCardEdit
}

/** Em edição o card também oferece "Editar widget" e "Remover widget". */
export interface WidgetCardEdit extends WidgetEditSource {
  onEdit?: () => void
  onRemove?: () => void
  /** Os botões P, M e G (TAM-01). */
  onResize?: (size: WidgetSize) => void
  /** Presente só onde o widget se arrasta: o título vira alça e aceita as setas (TAM-20). */
  onMove?: (direction: MoveDirection) => void
  /** Presente só para quem pode usar a IA (`ai.use`): "Pedir à IA" no menu e o painel no card. */
  ai?: WidgetAi
}

/** Os controles da IA de um widget. */
export interface WidgetAi {
  /** Há provedor de IA configurado (AIQ-16). */
  available: boolean
  /** O assistente está respondendo: um pedido por vez (CHAT-25). */
  busy?: boolean
  state: AiGenerationState
  onStart: (prompt: string) => void
  onCancel: () => void
}

function Body({
  dashboardId,
  version,
  widget,
  edit,
  density,
}: WidgetCardProps & { density: WidgetSize }) {
  const query = useWidgetResult(dashboardId, version, widget, edit)
  // Quem só vê não recebe o Cypher (`cypher` nulo) e nunca lê a mensagem crua do servidor (TBL-12).
  const canSeeErrors =
    edit !== undefined || widget.cypher !== null || widget.mcpCall !== undefined

  if (!hasWidgetQuery(widget, edit)) {
    return (
      <WidgetMessage density={density}>{MESSAGES.widgetNoQuery}</WidgetMessage>
    )
  }
  if (query.isError && !query.data) {
    return (
      <div className="flex flex-col items-start gap-2">
        <WidgetMessage density={density} error>
          {canSeeErrors ? query.error.message : MESSAGES.widgetLoadFailed}
        </WidgetMessage>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={() => query.refetch()}
        >
          Tentar novamente
        </Button>
      </div>
    )
  }
  if (!query.data) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-3/5" />
      </div>
    )
  }
  // Falha de uma atualização: os dados anteriores ficam e a hora da falha aparece (RFR-10).
  const refreshFailed = query.isError ? (
    <WidgetNote density={density}>
      {MESSAGES.refreshFailedAt(formatClock(query.errorUpdatedAt))}
    </WidgetNote>
  ) : null
  if (query.data.rows.length === 0) {
    return (
      <>
        <WidgetMessage density={density}>{MESSAGES.queryNoData}</WidgetMessage>
        {query.data.columnTypes && (
          <ResultTable result={query.data} density={density} />
        )}
        {refreshFailed}
      </>
    )
  }
  return (
    <>
      {query.data.columnTypes &&
        query.data.truncated &&
        widget.visualization !== 'TABLE' && (
          <WidgetMessage density={density}>
            {MESSAGES.rowsTruncated(query.data.rowLimit)}
          </WidgetMessage>
        )}
      <WidgetVisualization
        result={query.data}
        visualization={widget.visualization}
        config={widget.config}
        widgetId={widget.id}
        interactive={edit === undefined}
        density={density}
      />
      {refreshFailed}
    </>
  )
}

function WidgetMenu({
  title,
  edit,
  onAskAi,
}: {
  title: string
  edit: WidgetCardEdit
  onAskAi: () => void
}) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 shrink-0"
            aria-label={`Ações do widget ${title}`}
          >
            <MoreHorizontal aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => edit.onEdit?.()}>
            Editar widget
          </DropdownMenuItem>
          {edit.ai && (
            <DropdownMenuItem
              disabled={
                !edit.ai.available ||
                edit.ai.busy === true ||
                edit.ai.state.running !== undefined
              }
              onSelect={onAskAi}
            >
              <span className="flex flex-col">
                Pedir à IA
                {!edit.ai.available && (
                  <span className="text-muted-foreground text-xs">
                    {MESSAGES.llmNotConfigured}
                  </span>
                )}
              </span>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setConfirmOpen(true)}>
            Remover widget
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover o widget {title}?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => edit.onRemove?.()}>
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

const SIZE_BUTTON =
  // O anel é interno, porque o grupo recorta o que passa da borda do botão; no ativo ele
  // entra mais, para sobrar fundo ciano em volta e o anel escuro aparecer.
  'h-6 min-w-6 rounded-control px-1.5 text-xs font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring'

/** Os botões P, M e G; nenhum fica marcado numa medida livre (TAM-01, TAM-02). */
function SizeButtons({
  widget,
  onResize,
}: {
  widget: WidgetDto
  onResize: (size: WidgetSize) => void
}) {
  const chosen = exactSize(widget.layout)
  return (
    // biome-ignore lint/a11y/useSemanticElements: grupo de botões de alternância, não um fieldset de formulário
    <div
      role="group"
      aria-label={MESSAGES.widgetSizeGroup(widget.title)}
      className="flex shrink-0 overflow-hidden rounded-control border border-border"
    >
      {WIDGET_SIZE_ORDER.map((size) => (
        <button
          key={size}
          type="button"
          aria-label={MESSAGES.widgetSizeNames[size]}
          aria-pressed={chosen === size}
          title={MESSAGES.widgetSizeNames[size]}
          onClick={() => onResize(size)}
          className={cn(
            SIZE_BUTTON,
            chosen === size &&
              'bg-primary text-primary-foreground focus-visible:-outline-offset-4 focus-visible:outline-primary-foreground',
          )}
        >
          {size}
        </button>
      ))}
    </div>
  )
}

const ARROWS: Record<string, MoveDirection> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
}

/** O título do card: onde o widget se move, é a alça de arrasto e aceita as setas. */
function CardTitle({
  title,
  onMove,
  className,
}: {
  title: string
  onMove?: (direction: MoveDirection) => void
  className?: string
}) {
  const hintId = useId()
  if (!onMove) {
    return (
      <h3 className={cn('truncate font-semibold', className)} title={title}>
        {title}
      </h3>
    )
  }
  const move = (event: KeyboardEvent) => {
    const direction = ARROWS[event.key]
    if (!direction) return
    event.preventDefault()
    onMove(direction)
  }
  return (
    <>
      <h3
        className={cn(
          DRAG_HANDLE_CLASS,
          'cursor-move touch-none select-none font-semibold',
          className,
        )}
      >
        <button
          type="button"
          title={title}
          aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
          aria-describedby={hintId}
          onKeyDown={move}
          className="block w-full cursor-move truncate text-left font-semibold"
        >
          {title}
        </button>
      </h3>
      {/* fora do h3, para não entrar no nome do título */}
      <span id={hintId} className="sr-only">
        {MESSAGES.widgetMoveHint}
      </span>
    </>
  )
}

/** Cabeçalho em edição: título, P/M/G e o menu; em visualização, título e exportação. */
function CardHeader({
  widget,
  edit,
  onAskAi,
}: {
  widget: WidgetDto
  edit?: WidgetCardEdit
  onAskAi: () => void
}) {
  if (!edit) return <CardTitle title={widget.title} className="pr-8" />
  return (
    <div className="flex min-w-0 items-center gap-2">
      <CardTitle
        title={widget.title}
        onMove={edit.onMove}
        className="min-w-0 flex-1"
      />
      {edit.onResize && (
        <SizeButtons widget={widget} onResize={edit.onResize} />
      )}
      <WidgetMenu title={widget.title} edit={edit} onAskAi={onAskAi} />
    </div>
  )
}

/** O painel "Pedir à IA" dentro do card: abre pelo menu e fecha quando a geração acaba (AIQ-12). */
function CardAi({
  ai,
  open,
  onClose,
}: {
  ai: WidgetAi
  open: boolean
  onClose: () => void
}) {
  const [prompt, setPrompt] = useState('')
  const running = ai.state.running !== undefined
  const wasRunning = useRef(false)
  const cancelled = useRef(false)
  const error = ai.state.error?.message ?? null

  useEffect(() => {
    if (running) {
      wasRunning.current = true
      return
    }
    if (!wasRunning.current) return
    wasRunning.current = false
    if (!error && !cancelled.current) {
      setPrompt('')
      onClose()
    }
    cancelled.current = false
  }, [running, error, onClose])

  if (!open && !running && !error) return null
  return (
    <AskAiPanel
      value={prompt}
      onChange={setPrompt}
      onSubmit={() => ai.onStart(prompt.trim())}
      onCancel={() => {
        cancelled.current = true
        ai.onCancel()
      }}
      running={running}
      attempt={ai.state.running?.attempt ?? 1}
      error={error}
    />
  )
}

export function WidgetCard(props: WidgetCardProps) {
  const [askOpen, setAskOpen] = useState(false)
  const closeAsk = useCallback(() => setAskOpen(false), [])
  const cardRef = useRef<HTMLDivElement>(null)
  const density = useCardDensity(cardRef, sizeOfLayout(props.widget.layout))
  return (
    <div
      ref={cardRef}
      data-visualization={props.widget.visualization}
      data-density={density}
      className={cn(
        'ocean-widget relative flex h-full min-h-0 flex-col rounded-card bg-card',
        density === 'P' ? 'gap-2 p-3' : 'gap-3 p-4',
      )}
    >
      <CardHeader
        widget={props.widget}
        edit={props.edit}
        onAskAi={() => setAskOpen(true)}
      />
      {!props.edit && (
        <WidgetExportMenu
          dashboardId={props.dashboardId}
          version={props.version}
          widget={props.widget}
          cardRef={cardRef}
        />
      )}
      {props.edit?.ai && (
        <div className="min-h-0 overflow-y-auto empty:hidden">
          <CardAi ai={props.edit.ai} open={askOpen} onClose={closeAsk} />
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col">
        <Body {...props} density={density} />
      </div>
    </div>
  )
}

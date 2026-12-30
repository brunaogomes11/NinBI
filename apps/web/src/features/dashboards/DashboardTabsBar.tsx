import { type DashboardTabDto, MESSAGES } from '@ninbi/contracts'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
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
import { cn } from '@/lib/utils'
import { TAB_ACTION_CLASS, TabNameEditor } from './TabNameEditor'

/** Ações de edição das abas; presentes só em modo de edição. */
export interface TabsEdit {
  /** Cria a aba e devolve o id dela. */
  onAdd: () => string
  onRename: (tabId: string, name: string) => void
  onRemove: (tabId: string) => void
}

/** Setas, Home e End entre as abas (ABA-17); nulo quando a tecla não navega. */
function tabForKey(
  tabs: DashboardTabDto[],
  index: number,
  key: string,
): DashboardTabDto | null {
  const last = tabs.length - 1
  const targets: Record<string, number> = {
    ArrowLeft: index === 0 ? last : index - 1,
    ArrowRight: index === last ? 0 : index + 1,
    Home: 0,
    End: last,
  }
  return tabs[targets[key] ?? -1] ?? null
}

/** Rola só a barra, nunca a página, até a aba ativa aparecer inteira (ABA-18). */
function revealActive(strip: HTMLElement) {
  const parts = strip.querySelectorAll('[data-tab-active]')
  const first = parts[0]
  const last = parts[parts.length - 1]
  if (!first || !last) return
  const view = strip.getBoundingClientRect()
  const left = first.getBoundingClientRect().left - view.left
  const right = last.getBoundingClientRect().right - view.right
  if (left < 0) strip.scrollLeft += left
  else if (right > 0) strip.scrollLeft += Math.min(right, left)
}

/**
 * Lápis e lixeira da aba ativa. Ficam fora do `tablist`, que só aceita abas; o `order`
 * os encosta na aba ativa.
 */
function ActiveTabActions({
  tab,
  order,
  single,
  onRename,
  onRemove,
}: {
  tab: DashboardTabDto
  order: number
  single: boolean
  onRename: () => void
  onRemove: () => void
}) {
  return (
    <div
      data-tab-active
      style={{ order }}
      className="tab-folder tab-folder-active tab-folder-end flex h-[42px] shrink-0 items-center pr-1"
    >
      <button
        type="button"
        aria-label={MESSAGES.tabRename(tab.name)}
        title={MESSAGES.tabRename(tab.name)}
        className={TAB_ACTION_CLASS}
        onClick={onRename}
      >
        <Pencil aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label={MESSAGES.tabRemove(tab.name)}
        // `aria-disabled` em vez de `disabled`: a dica com o motivo continua aparecendo.
        aria-disabled={single}
        title={single ? MESSAGES.tabLast : MESSAGES.tabRemove(tab.name)}
        className={cn(
          TAB_ACTION_CLASS,
          'hover:text-destructive aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:bg-transparent aria-disabled:hover:text-inherit',
        )}
        onClick={onRemove}
      >
        <Trash2 aria-hidden="true" />
      </button>
    </div>
  )
}

function RemoveTabDialog({
  tab,
  onConfirm,
  onClose,
  tabRef,
}: {
  tab: DashboardTabDto | null
  onConfirm: (tab: DashboardTabDto) => void
  onClose: () => void
  tabRef: RefObject<HTMLButtonElement | null>
}) {
  return (
    <AlertDialog
      open={tab !== null}
      onOpenChange={(open) => !open && onClose()}
    >
      <AlertDialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          tabRef.current?.focus()
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>
            Excluir a aba {tab?.name} e seus {tab?.widgets.length}{' '}
            {tab?.widgets.length === 1 ? 'widget' : 'widgets'}?
          </AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction onClick={() => tab && onConfirm(tab)}>
            Excluir
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Abas do dashboard em formato de pasta; a barra rola na horizontal sem quebrar linha (TAB-08). */
export function DashboardTabsBar({
  tabs,
  activeTabId,
  onSelect,
  edit,
  onStartEdit,
}: {
  tabs: DashboardTabDto[]
  activeTabId: string
  onSelect: (tabId: string) => void
  edit?: TabsEdit
  /** Presente só fora da edição, para quem pode editar (ABA-15). */
  onStartEdit?: () => void
}) {
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<DashboardTabDto | null>(null)
  const strip = useRef<HTMLDivElement>(null)
  const activeTab = useRef<HTMLButtonElement>(null)
  const refocus = useRef(false)
  const editing = edit !== undefined
  const activeIndex = tabs.findIndex((tab) => tab.id === activeTabId)
  const active = tabs[activeIndex]
  const renaming = editing && renamingId === activeTabId

  // biome-ignore lint/correctness/useExhaustiveDependencies: a aba ativa muda de lugar e de largura com cada um destes
  useEffect(() => {
    if (strip.current) revealActive(strip.current)
    if (refocus.current && !renaming) {
      refocus.current = false
      activeTab.current?.focus({ preventScroll: true })
    }
  }, [activeTabId, renaming, editing, tabs.length])

  function rename(tabId: string) {
    onSelect(tabId)
    setNameError(null)
    setRenamingId(tabId)
  }

  function requestRemove(tab: DashboardTabDto) {
    if (tabs.length === 1) return
    if (tab.widgets.length > 0) {
      setRemoving(tab)
      return
    }
    refocus.current = true
    edit?.onRemove(tab.id)
  }

  function onTabKeyDown(
    event: KeyboardEvent,
    tab: DashboardTabDto,
    index: number,
  ) {
    const next = tabForKey(tabs, index, event.key)
    if (next) {
      event.preventDefault()
      refocus.current = next.id !== activeTabId
      onSelect(next.id)
      return
    }
    if (!editing) return
    if (event.key === 'F2') rename(tab.id)
    if (event.key === 'Delete') requestRemove(tab)
  }

  return (
    <div className="tab-folder-bar">
      {nameError && (
        <p role="alert" className="pb-1.5 text-destructive text-sm">
          {nameError}
        </p>
      )}
      <div className="flex items-end gap-2">
        <div
          ref={strip}
          className="flex min-w-0 items-end overflow-x-auto whitespace-nowrap [scrollbar-width:none]"
        >
          <div
            role="tablist"
            aria-label="Abas do dashboard"
            className="contents"
          >
            {tabs.map((tab, index) => {
              const selected = index === activeIndex
              if (selected && renaming) return null
              return (
                <button
                  key={tab.id}
                  ref={selected ? activeTab : undefined}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  data-tab-active={selected || undefined}
                  title={tab.name}
                  style={{ order: index * 2 }}
                  onClick={() => onSelect(tab.id)}
                  onDoubleClick={() => editing && rename(tab.id)}
                  onKeyDown={(event) => onTabKeyDown(event, tab, index)}
                  className={cn(
                    'tab-folder max-w-[200px] shrink-0 truncate px-3.5 font-medium text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                    index > 0 && 'ml-1',
                    selected ? 'tab-folder-active h-[42px]' : 'h-9',
                    selected && editing && 'tab-folder-start pr-1.5',
                  )}
                >
                  {tab.name}
                </button>
              )
            })}
          </div>
          {edit && active && !renaming && (
            <ActiveTabActions
              tab={active}
              order={activeIndex * 2 + 1}
              single={tabs.length === 1}
              onRename={() => rename(active.id)}
              onRemove={() => requestRemove(active)}
            />
          )}
          {edit && active && renaming && (
            <div
              data-tab-active
              style={{ order: activeIndex * 2 }}
              className={cn(
                'tab-folder tab-folder-active flex h-[42px] shrink-0 items-center pr-1',
                activeIndex > 0 && 'ml-1',
              )}
            >
              <TabNameEditor
                key={active.id}
                initialName={active.name}
                onError={setNameError}
                onRename={(name) => edit.onRename(active.id, name)}
                onClose={(focusTab) => {
                  refocus.current = focusTab
                  setNameError(null)
                  // "Nova aba" pode já ter aberto o nome de outra.
                  setRenamingId((id) => (id === active.id ? null : id))
                }}
              />
            </div>
          )}
        </div>
        {edit && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mb-1 shrink-0 border-dashed"
            onClick={() => rename(edit.onAdd())}
          >
            <Plus aria-hidden="true" />
            {MESSAGES.tabNew}
          </Button>
        )}
        {onStartEdit && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mb-1 ml-auto shrink-0"
            onClick={onStartEdit}
          >
            <Pencil aria-hidden="true" />
            {MESSAGES.tabsEdit}
          </Button>
        )}
      </div>
      {edit && (
        <RemoveTabDialog
          tab={removing}
          tabRef={activeTab}
          onClose={() => setRemoving(null)}
          onConfirm={(tab) => edit.onRemove(tab.id)}
        />
      )}
    </div>
  )
}

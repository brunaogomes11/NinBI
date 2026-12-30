import type { DashboardTabDto } from '@ninbi/contracts'
import type { ReactNode } from 'react'
import { DashboardTabsBar } from './DashboardTabsBar'
import { addTab, removeTab, renameTab, tabAfterRemoval } from './draft'
import type { DashboardEditor } from './useDashboardEditor'

/** As abas em pasta e a moldura com o conteúdo da aba ativa (ABA-20). */
export function DashboardFolder({
  tabs,
  activeTab,
  onSelect,
  editor,
  canEdit,
  children,
}: {
  tabs: DashboardTabDto[]
  activeTab: DashboardTabDto
  onSelect: (tabId: string) => void
  editor: Pick<DashboardEditor, 'draft' | 'change' | 'start'>
  canEdit: boolean
  children: ReactNode
}) {
  const { draft, change, start } = editor
  return (
    <div>
      <DashboardTabsBar
        tabs={tabs}
        activeTabId={activeTab.id}
        onSelect={onSelect}
        onStartEdit={canEdit && !draft ? start : undefined}
        edit={
          draft
            ? {
                onAdd: () => {
                  const id = crypto.randomUUID()
                  change((current) => addTab(current, id))
                  return id
                },
                onRename: (tabId, name) =>
                  change((current) => renameTab(current, tabId, name)),
                onRemove: (tabId) => {
                  change((current) => removeTab(current, tabId))
                  const next = tabAfterRemoval(tabs, tabId)
                  if (next) onSelect(next)
                },
              }
            : undefined
        }
      />
      <div
        role="tabpanel"
        aria-label={activeTab.name}
        className="tab-folder-frame"
      >
        {children}
      </div>
    </div>
  )
}

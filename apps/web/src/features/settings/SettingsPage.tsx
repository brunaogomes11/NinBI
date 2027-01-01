import type { ComponentType } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ForbiddenPage } from '@/features/auth/ForbiddenPage'
import { ConnectionsTab } from '@/features/connections/ConnectionsTab'
import { DashboardsTab } from '@/features/dashboards/DashboardsTab'
import { LlmSettingsTab } from '@/features/llm/LlmSettingsTab'
import { AuthorizedAppsTab } from '@/features/oauth/AuthorizedAppsTab'
import { OrganizationTab } from '@/features/organizations/OrganizationTab'
import {
  useMember,
  useOrganizationPath,
} from '@/features/organizations/organization-context'
import { UsersTab } from '@/features/users/UsersTab'
import { visibleSettingsTabs } from './settingsTabs'

/** Conteúdo de cada aba pelo id; cada feature registra o seu aqui. */
const TAB_CONTENT: Record<string, ComponentType> = {
  conexoes: ConnectionsTab,
  membros: UsersTab,
  dashboards: DashboardsTab,
  llm: LlmSettingsTab,
  aplicativos: AuthorizedAppsTab,
  organizacao: OrganizationTab,
}

/** `/configuracoes` abre a primeira aba que o papel vê. */
export function SettingsIndexRedirect() {
  const { user } = useMember()
  const pathTo = useOrganizationPath()
  const first = user ? visibleSettingsTabs(user.role)[0] : undefined
  if (!first) return <ForbiddenPage />
  return <Navigate to={pathTo(`/configuracoes/${first.id}`)} replace />
}

/** `/configuracoes/:aba`: a aba aberta vive na URL, então recarregar mantém a aba. */
export function SettingsPage() {
  const { user } = useMember()
  const { aba } = useParams()
  const navigate = useNavigate()
  const pathTo = useOrganizationPath()
  const tabs = user ? visibleSettingsTabs(user.role) : []

  // Endereço de quando a aba se chamava "Usuários".
  if (aba === 'usuarios') {
    return <Navigate to={pathTo('/configuracoes/membros')} replace />
  }
  if (!tabs.some((tab) => tab.id === aba)) return <ForbiddenPage />

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-semibold text-2xl">Configurações</h1>
      <Tabs
        value={aba}
        onValueChange={(id) => navigate(pathTo(`/configuracoes/${id}`))}
      >
        <TabsList>
          {tabs.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id}>
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map((tab) => {
          const Content = TAB_CONTENT[tab.id]
          return (
            <TabsContent key={tab.id} value={tab.id}>
              {Content && <Content />}
            </TabsContent>
          )
        })}
      </Tabs>
    </div>
  )
}

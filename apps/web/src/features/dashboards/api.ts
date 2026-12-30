import {
  type DashboardCreateInput,
  type DashboardDto,
  type DashboardSaveInput,
  type DashboardSummaryDto,
  type McpPreviewInput,
  MESSAGES,
  type QueryParamValue,
  type QueryResultDto,
  type SidebarDto,
  type SidebarIcon,
} from '@ninbi/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { setDashboardIcon, toLayoutInput } from '@/features/sidebar/layout'
import { apiFetch } from '@/lib/api'

export function previewMcp(
  dashboardId: string,
  body: McpPreviewInput,
  signal?: AbortSignal,
): Promise<QueryResultDto> {
  return apiFetch<QueryResultDto>(
    `/api/dashboards/${dashboardId}/mcp/preview`,
    { method: 'POST', body, signal },
  )
}

/** Executa o Cypher salvo de um widget, pelo id (quem só vê usa esta rota). */
export function runWidget(
  dashboardId: string,
  widgetId: string,
  params: Record<string, QueryParamValue>,
  signal?: AbortSignal,
): Promise<QueryResultDto> {
  return apiFetch<QueryResultDto>(
    `/api/dashboards/${dashboardId}/widgets/${widgetId}/run`,
    { method: 'POST', body: { params }, signal },
  )
}

/** Executa um Cypher enviado como texto (só quem edita o dashboard). */
export function runQuery(
  dashboardId: string,
  body: {
    cypher: string
    connectionId?: string
    params?: Record<string, QueryParamValue>
  },
  signal?: AbortSignal,
): Promise<QueryResultDto> {
  return apiFetch<QueryResultDto>(`/api/dashboards/${dashboardId}/query`, {
    method: 'POST',
    body,
    signal,
  })
}

export const SIDEBAR_QUERY_KEY = ['sidebar'] as const

/** Dashboards e grupos da sidebar do usuário, na ordem que ele definiu. */
export function useSidebar() {
  return useQuery({
    queryKey: SIDEBAR_QUERY_KEY,
    queryFn: () => apiFetch<SidebarDto>('/api/sidebar'),
  })
}

/**
 * Grava a organização da sidebar. Aplica a mudança na hora; se a gravação
 * falha, devolve o layout anterior e avisa (SIDE-12).
 */
export function useSaveSidebar(
  errorMessage: string = MESSAGES.sidebarSaveFailed,
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (layout: SidebarDto) =>
      apiFetch<SidebarDto>('/api/sidebar', {
        method: 'PUT',
        body: toLayoutInput(layout),
      }),
    onMutate: async (layout) => {
      await queryClient.cancelQueries({ queryKey: SIDEBAR_QUERY_KEY })
      const previous = queryClient.getQueryData<SidebarDto>(SIDEBAR_QUERY_KEY)
      queryClient.setQueryData(SIDEBAR_QUERY_KEY, layout)
      return { previous }
    },
    onError: (_error, _layout, context) => {
      queryClient.setQueryData(SIDEBAR_QUERY_KEY, context?.previous)
      toast.error(errorMessage)
    },
    onSuccess: (saved) => queryClient.setQueryData(SIDEBAR_QUERY_KEY, saved),
  })
}

/** Troca o ícone do dashboard na hora; se a gravação falha, volta o anterior (MENU-11). */
export function useSetDashboardIcon() {
  const queryClient = useQueryClient()

  function apply(dashboardId: string, icon: SidebarIcon | null) {
    queryClient.setQueryData<SidebarDto>(
      SIDEBAR_QUERY_KEY,
      (sidebar) => sidebar && setDashboardIcon(sidebar, dashboardId, icon),
    )
    queryClient.setQueryData<DashboardDto>(
      dashboardQueryKey(dashboardId),
      (dashboard) => dashboard && { ...dashboard, icon },
    )
  }

  return useMutation({
    mutationFn: ({ dashboardId, icon }: IconChange) =>
      apiFetch(`/api/dashboards/${dashboardId}/icon`, {
        method: 'PUT',
        body: { icon },
      }),
    onMutate: async ({ dashboardId, icon }) => {
      await queryClient.cancelQueries({ queryKey: SIDEBAR_QUERY_KEY })
      apply(dashboardId, icon)
    },
    onError: (_error, { dashboardId, previous }) => {
      apply(dashboardId, previous)
      toast.error(MESSAGES.iconSaveFailed)
    },
    // `onMutate` cancela a carga em andamento; sem refazê-la, o menu ficaria nos esqueletos.
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: SIDEBAR_QUERY_KEY }),
  })
}

interface IconChange {
  dashboardId: string
  icon: SidebarIcon | null
  previous: SidebarIcon | null
}

/** Cria o dashboard (dono = usuário, uma aba "Aba 1") e atualiza a sidebar. */
export function useCreateDashboard() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (values: DashboardCreateInput) =>
      apiFetch<DashboardDto>('/api/dashboards', {
        method: 'POST',
        body: values,
      }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: SIDEBAR_QUERY_KEY }),
  })
}

export const dashboardQueryKey = (id: string) => ['dashboard', id] as const

/** Um dashboard com abas, widgets e as permissões do usuário sobre ele. */
export function useDashboard(id: string) {
  return useQuery({
    queryKey: dashboardQueryKey(id),
    queryFn: ({ signal }) =>
      apiFetch<DashboardDto>(`/api/dashboards/${id}`, { signal }),
  })
}

export const ALL_DASHBOARDS_QUERY_KEY = ['dashboards', 'all'] as const

/** Todos os dashboards, para quem tem `dashboards.all` (aba "Dashboards" das Configurações). */
export function useAllDashboards() {
  return useQuery({
    queryKey: ALL_DASHBOARDS_QUERY_KEY,
    queryFn: () => apiFetch<DashboardSummaryDto[]>('/api/dashboards'),
  })
}

/** Grava o dashboard inteiro (nome, conexão, abas, widgets, layout) com a versão lida. */
export function useSaveDashboard(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: DashboardSaveInput) =>
      apiFetch<DashboardDto>(`/api/dashboards/${id}`, {
        method: 'PUT',
        body: payload,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(dashboardQueryKey(id), saved)
      void queryClient.invalidateQueries({ queryKey: ALL_DASHBOARDS_QUERY_KEY })
      return queryClient.invalidateQueries({ queryKey: SIDEBAR_QUERY_KEY })
    },
  })
}

/** Exclui o dashboard (e abas e widgets) e atualiza a sidebar. */
export function useDeleteDashboard(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => apiFetch(`/api/dashboards/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: dashboardQueryKey(id) })
      void queryClient.invalidateQueries({ queryKey: ALL_DASHBOARDS_QUERY_KEY })
      await queryClient.invalidateQueries({ queryKey: SIDEBAR_QUERY_KEY })
    },
  })
}

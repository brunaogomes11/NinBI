import type { McpServer } from '@modelcontextprotocol/server'
import {
  can,
  type DashboardDto,
  dashboardCreateSchema,
  dashboardOperationsSchema,
  FILTER_TYPES,
  MAX_DASHBOARD_OPERATIONS,
  REFRESH_INTERVALS,
  WIDGET_VISUALIZATIONS,
  widgetMappingSchemas,
} from '@ninbi/contracts'
import { inArray } from 'drizzle-orm'
import { z } from 'zod'
import type { SessionUser } from '../../auth/session.service'
import { ZodValidationPipe } from '../../common/zod.pipe'
import type { DashboardAccessService } from '../../dashboard-access/dashboard-access.service'
import type { DashboardsService } from '../../dashboards/dashboards.service'
import type { AppDatabase } from '../../database/database.module'
import { connections, dashboards } from '../../database/schema'
import type { SourceRegistry } from '../../sources/source-registry'
import {
  applyOperations,
  type DashboardDraft,
  draftFromDto,
} from '../dashboard-operations'
import { runTool, type ToolLogContext } from '../tool-result'
import type { WidgetProbeService } from '../widget-probe.service'

export interface DashboardToolDeps {
  db: AppDatabase
  dashboards: DashboardsService
  access: DashboardAccessService
  sources: SourceRegistry
  probes: WidgetProbeService
  newId: () => string
}

/** Descrição do `config` de cada visualização, gerada dos schemas dos contratos (MCPS-25). */
export function visualizationGuide(): string {
  const lines = WIDGET_VISUALIZATIONS.map((visualization) => {
    if (visualization === 'TABLE') {
      return '- TABLE: config {} (mostra todas as colunas)'
    }
    const json = z.toJSONSchema(widgetMappingSchemas[visualization]) as {
      properties?: Record<
        string,
        {
          type?: string | string[]
          items?: unknown
          anyOf?: { type?: string }[]
        }
      >
      required?: string[]
    }
    const fields = Object.entries(json.properties ?? {}).map(
      ([name, schema]) => {
        const nullable = schema.anyOf?.some((option) => option.type === 'null')
        const type =
          schema.type === 'array'
            ? 'coluna[]'
            : schema.type === 'boolean'
              ? 'boolean'
              : 'coluna'
        return `${name}: ${type}${nullable ? ' | null' : ''}`
      },
    )
    return `- ${visualization}: config { mapping: { ${fields.join(', ')} } }`
  })
  return lines.join('\n')
}

const OPERATIONS_GUIDE =
  () => `Operações (aplicadas em ordem; se uma falhar, nada é gravado):
- rename_dashboard {name}
- set_refresh_interval {seconds: ${REFRESH_INTERVALS.join(' | ')}}
- set_connection {connectionId | null}
- create_tab {ref?, name}; rename_tab {tabId, name}; remove_tab {tabId}
- create_widget {ref?, tabId, title, query, visualization, config?, layout?}
- update_widget {widgetId, title?, query?, visualization?, config?}
- move_widget {widgetId, tabId?, layout?}; remove_widget {widgetId}
- create_filter {ref?, label, parameter, filterType, options?, defaultValue?}
- update_filter {filterId, label?, parameter?, filterType?, options?, defaultValue?}; remove_filter {filterId}
tabId, widgetId e filterId aceitam o id existente ou a ref declarada antes na mesma chamada.
query é SQL no dialeto do banco ou Cypher (Neo4j), conforme a linguagem da conexão; só leitura (SELECT/WITH ou MATCH/RETURN). Filtros entram na consulta como $parametro em todos os bancos, SQL e Cypher (o NinBI troca pelo marcador do driver; nunca use :parametro nem @parametro). Filtro vazio chega como nulo: em SQL use "$nome IS NULL OR coluna = $nome" e, para lista, "$nome IS NULL OR coluna IN ($nome)". DATE_RANGE vira $<parametro>_inicio e $<parametro>_fim.
"coluna" é o nome de uma coluna devolvida pela consulta. config pode ter crossFilter {filterId, column} (menos KPI) para filtrar por clique.
filterType: ${FILTER_TYPES.join(', ')}. SINGLE_SELECT e MULTI_SELECT exigem options {source: "STATIC", values: [...]} ou {source: "QUERY", cypher: "<consulta>"}.
layout: grade de 12 colunas {x, y, w, h}, w de 2 a 12, h >= 2, sem sobrepor outro widget da aba; sem layout o NinBI posiciona.
Visualizações:
${visualizationGuide()}
Máximo de ${MAX_DASHBOARD_OPERATIONS} operações por chamada. Cada widget criado ou com consulta nova é executado uma vez: a resposta traz em probes as colunas (sem dados) ou o erro, para você corrigir com update_widget.`

const widgetOutput = z.object({
  id: z.string(),
  title: z.string(),
  source: z.enum(['query', 'mcp']),
  query: z.string().nullable(),
  visualization: z.string(),
  config: z.record(z.string(), z.unknown()),
  layout: z.object({
    x: z.number(),
    y: z.number(),
    w: z.number(),
    h: z.number(),
  }),
})

const probeOutput = z.object({
  widgetId: z.string(),
  title: z.string(),
  columns: z.array(z.string()).optional(),
  error: z.object({ code: z.string(), message: z.string() }).optional(),
  skipped: z.boolean().optional(),
})

const editOutput = z.object({
  dashboardId: z.string(),
  version: z.number(),
  changes: z.array(z.string()),
  probes: z.array(probeOutput),
})

function dashboardOutput(dto: DashboardDto) {
  return {
    id: dto.id,
    name: dto.name,
    version: dto.version,
    connectionId: dto.connectionId,
    connectionType: dto.connectionType,
    permission: dto.permissions.delete
      ? 'owner'
      : dto.permissions.edit
        ? 'edit'
        : 'view',
    refreshIntervalSec: dto.refreshIntervalSec,
    filters: dto.filters,
    tabs: dto.tabs.map((tab) => ({
      id: tab.id,
      name: tab.name,
      widgets: tab.widgets.map((widget) => ({
        id: widget.id,
        title: widget.title,
        source: widget.sourceKind === 'MCP' ? 'mcp' : 'query',
        query: widget.cypher,
        visualization: widget.visualization,
        config: widget.config,
        layout: widget.layout,
      })),
    })),
  }
}

export function registerDashboardTools(
  server: McpServer,
  user: SessionUser,
  deps: DashboardToolDeps,
  log: ToolLogContext,
): void {
  /** Valida e aplica as operações a um rascunho, sem gravar nada (AD-144). */
  const apply = async (draft: DashboardDraft, rawOperations: unknown) => {
    const operations = new ZodValidationPipe(
      dashboardOperationsSchema,
    ).transform(rawOperations)
    const known = await knownConnections(deps.db, [
      ...(draft.connectionId ? [draft.connectionId] : []),
      ...operations.flatMap((operation) =>
        operation.type === 'set_connection' && operation.connectionId
          ? [operation.connectionId]
          : [],
      ),
    ])
    const applied = applyOperations(draft, operations, {
      newId: deps.newId,
      connectionExists: (id) => known.has(id),
      validateQuery: (connectionId, query) => {
        const type = known.get(connectionId)
        if (!type) return `conexão ${connectionId} não existe`
        const check = deps.sources.for(type).validate(query)
        return check.ok ? null : check.message
      },
    })
    return { applied, known }
  }

  /** Aplica, grava com a versão informada (AD-043) e executa os widgets novos ou alterados. */
  const edit = async (
    dashboardId: string,
    version: number,
    rawOperations: unknown,
  ) => {
    // Formato das operações antes de tudo; `assert` antes de ler: quem só vê recebe a recusa
    // sem que nada seja aplicado (MCPS-23).
    new ZodValidationPipe(dashboardOperationsSchema).transform(rawOperations)
    await deps.access.assert(user, dashboardId, 'edit')
    const current = await deps.dashboards.get(user, dashboardId)
    const { applied, known } = await apply(
      { ...draftFromDto(current), version },
      rawOperations,
    )
    const saved = await deps.dashboards.save(user, dashboardId, applied.input)
    const byId = new Map(
      saved.tabs
        .flatMap((tab) => tab.widgets)
        .map((widget) => [widget.id, widget]),
    )
    const type = saved.connectionId ? known.get(saved.connectionId) : undefined
    const probes = await deps.probes.probe(
      user,
      saved.connectionId && type
        ? { id: saved.connectionId, dialect: deps.sources.for(type).dialect }
        : null,
      applied.probeWidgetIds.flatMap((id) => {
        const widget = byId.get(id)
        return widget
          ? [
              {
                id: widget.id,
                title: widget.title,
                cypher: widget.cypher,
                visualization: widget.visualization as never,
                config: widget.config,
                layout: widget.layout,
              },
            ]
          : []
      }),
      saved.filters,
    )
    return {
      dashboardId: saved.id,
      version: saved.version,
      changes: applied.changes,
      probes,
    }
  }

  server.registerTool(
    'list_dashboards',
    {
      title: 'Listar dashboards',
      description:
        'Lista os dashboards que você alcança no NinBI (os seus, os compartilhados com você e, para Admin, todos), com sua permissão em cada um: owner, edit ou view.',
      inputSchema: z.object({}),
      outputSchema: z.object({
        dashboards: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            connectionId: z.string().nullable(),
            permission: z.enum(['owner', 'edit', 'view']),
          }),
        ),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => runTool('list_dashboards', log, () => listDashboards(user, deps)),
  )

  server.registerTool(
    'get_dashboard',
    {
      title: 'Ler um dashboard',
      description:
        'Devolve o dashboard inteiro: nome, conexão, versão, abas, widgets (consulta, visualização, config e layout), filtros e intervalo de atualização. Leia antes de editar e use a versão em edit_dashboard. Widgets com source "mcp" vêm de servidores MCP e só podem ter o título, a posição ou ser removidos.',
      inputSchema: z.object({ dashboardId: z.string() }),
      outputSchema: z.object({
        id: z.string(),
        name: z.string(),
        version: z.number(),
        connectionId: z.string().nullable(),
        connectionType: z.string().nullable(),
        permission: z.enum(['owner', 'edit', 'view']),
        refreshIntervalSec: z.number(),
        filters: z.array(z.record(z.string(), z.unknown())),
        tabs: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            widgets: z.array(widgetOutput),
          }),
        ),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ dashboardId }) =>
      runTool('get_dashboard', log, async () =>
        dashboardOutput(await deps.dashboards.get(user, dashboardId)),
      ),
  )

  if (can(user.role, 'dashboards.create')) {
    server.registerTool(
      'create_dashboard',
      {
        title: 'Criar um dashboard',
        description: `Cria um dashboard seu com uma aba "Aba 1" e, opcionalmente, aplica operações nele, como edit_dashboard. Nas operações, a aba inicial atende por tabId "aba1".\n\n${OPERATIONS_GUIDE()}`,
        inputSchema: z.object({
          name: z.string().describe('Nome do dashboard, até 80 caracteres'),
          connectionId: z
            .string()
            .nullable()
            .describe('id de list_connections'),
          operations: z.array(z.record(z.string(), z.unknown())).optional(),
        }),
        outputSchema: editOutput,
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          openWorldHint: false,
        },
      },
      ({ name, connectionId, operations }) =>
        runTool('create_dashboard', log, async () => {
          const input = new ZodValidationPipe(dashboardCreateSchema).transform({
            name,
            connectionId,
          })
          if (!operations?.length) {
            const created = await deps.dashboards.create(user, input)
            return {
              dashboardId: created.id,
              version: created.version,
              changes: [],
              probes: [],
            }
          }
          // Ensaio num rascunho igual ao dashboard novo: operação inválida não deixa nada gravado.
          const trialTab = deps.newId()
          await apply(
            {
              version: 1,
              name: input.name,
              connectionId: input.connectionId,
              tabs: [{ id: trialTab, name: 'Aba 1', widgets: [] }],
              filters: [],
              refreshIntervalSec: 0,
            },
            withFirstTab(operations, trialTab),
          )
          const created = await deps.dashboards.create(user, input)
          try {
            return await edit(
              created.id,
              created.version,
              withFirstTab(operations, created.tabs[0]?.id),
            )
          } catch (error) {
            // Falhou depois de criar (ex.: gravação recusada): não sobra dashboard vazio.
            await deps.dashboards
              .remove(user, created.id)
              .catch(() => undefined)
            throw error
          }
        }),
    )
  }

  // ACL-02: o Visualizador nunca edita, nem com compartilhamento de edição.
  if (user.role === 'VIEWER') return

  server.registerTool(
    'edit_dashboard',
    {
      title: 'Alterar um dashboard',
      description: `Aplica operações a um dashboard que você pode editar e grava, com controle de versão: informe a version lida em get_dashboard; se outra pessoa gravou antes, a chamada é recusada com DASHBOARD_VERSION_CONFLICT e você deve ler de novo.\n\n${OPERATIONS_GUIDE()}`,
      inputSchema: z.object({
        dashboardId: z.string(),
        version: z.number().int(),
        operations: z.array(z.record(z.string(), z.unknown())),
      }),
      outputSchema: editOutput,
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    ({ dashboardId, version, operations }) =>
      runTool('edit_dashboard', log, () =>
        edit(dashboardId, version, operations),
      ),
  )
}

/** A primeira aba atende pela ref "aba1" para a IA poder criar widgets nela já na criação. */
function withFirstTab(
  operations: Record<string, unknown>[],
  firstTab: string | undefined,
): Record<string, unknown>[] {
  if (!firstTab) return operations
  return operations.map((operation) =>
    operation.tabId === 'aba1' ? { ...operation, tabId: firstTab } : operation,
  )
}

function permissionOf(access: {
  canDelete: boolean
  canEdit: boolean
}): 'owner' | 'edit' | 'view' {
  if (access.canDelete) return 'owner'
  return access.canEdit ? 'edit' : 'view'
}

/** Os dashboards que o usuário alcança, com a permissão em cada um (MCPS-17). */
async function listDashboards(user: SessionUser, deps: DashboardToolDeps) {
  const ids = can(user.role, 'dashboards.all')
    ? null
    : await deps.access.sidebarDashboardIds(user)
  if (ids !== null && ids.length === 0) return { dashboards: [] }
  const rows = await deps.db
    .select({
      id: dashboards.id,
      name: dashboards.name,
      connectionId: dashboards.connectionId,
    })
    .from(dashboards)
    .where(ids === null ? undefined : inArray(dashboards.id, ids))
  const list = []
  for (const row of rows) {
    const access = await deps.access.find(user, row.id)
    if (access) list.push({ ...row, permission: permissionOf(access) })
  }
  list.sort((a, b) =>
    a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }),
  )
  return { dashboards: list }
}

async function knownConnections(db: AppDatabase, ids: string[]) {
  const unique = [...new Set(ids)].filter((id) => /^[0-9a-f-]{36}$/i.test(id))
  if (!unique.length)
    return new Map<string, (typeof connections.$inferSelect)['type']>()
  const rows = await db
    .select({ id: connections.id, type: connections.type })
    .from(connections)
    .where(inArray(connections.id, unique))
  return new Map(rows.map((row) => [row.id, row.type]))
}

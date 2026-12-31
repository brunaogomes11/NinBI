import { randomUUID } from 'node:crypto'
import { McpServer, type McpServerFactory } from '@modelcontextprotocol/server'
import { Inject, Injectable } from '@nestjs/common'
import { can } from '@ninbi/contracts'
import { ConnectionsService } from '../connections/connections.service'
import { DashboardAccessService } from '../dashboard-access/dashboard-access.service'
import { DashboardsService } from '../dashboards/dashboards.service'
import { type AppDatabase, DB } from '../database/database.module'
import type { McpAuthExtra } from '../oauth/oauth-token-verifier'
import { SchemaQueryService } from '../schema/schema-query.service'
import { SourceRegistry } from '../sources/source-registry'
import {
  registerConnectionManageTools,
  registerConnectionReadTools,
} from './tools/connection-tools'
import { registerDashboardTools } from './tools/dashboard-tools'
import { WidgetProbeService } from './widget-probe.service'

export const MCP_SERVER_VERSION = '1.0.0'

const INSTRUCTIONS = `Servidor MCP do NinBI, plataforma de BI. Você age como o usuário que autorizou este acesso, com as permissões do papel dele.
Fluxo típico: list_connections -> get_connection_schema (para escrever consultas certas) -> create_dashboard (com operações) ou get_dashboard + edit_dashboard.
As consultas são só leitura, em SQL do banco ou Cypher (Neo4j). Depois de gravar, confira probes: colunas sem dados ou o erro da consulta, e corrija com update_widget.`

/** Uma instância por requisição, só com as ferramentas que o papel do usuário permite (AD-143). */
@Injectable()
export class NinbiMcpServerFactory {
  constructor(
    @Inject(DB) private readonly db: AppDatabase,
    @Inject(ConnectionsService)
    private readonly connections: ConnectionsService,
    @Inject(SchemaQueryService) private readonly schemas: SchemaQueryService,
    @Inject(DashboardsService) private readonly dashboards: DashboardsService,
    @Inject(DashboardAccessService)
    private readonly access: DashboardAccessService,
    @Inject(SourceRegistry) private readonly sources: SourceRegistry,
    @Inject(WidgetProbeService) private readonly probes: WidgetProbeService,
  ) {}

  readonly factory: McpServerFactory = (ctx) => {
    const extra = ctx.authInfo?.extra as McpAuthExtra | undefined
    const server = new McpServer(
      { name: 'ninbi', version: MCP_SERVER_VERSION },
      { instructions: INSTRUCTIONS, capabilities: { tools: {} } },
    )
    if (!extra?.user) return server
    const { user } = extra
    const log = { userId: user.id, clientId: ctx.authInfo?.clientId ?? '-' }
    const connectionDeps = {
      organizationId: user.organizationId,
      connections: this.connections,
      schemas: this.schemas,
    }
    if (can(user.role, 'connections.read')) {
      registerConnectionReadTools(server, connectionDeps, log)
    }
    if (can(user.role, 'connections.manage')) {
      registerConnectionManageTools(server, connectionDeps, log)
    }
    registerDashboardTools(
      server,
      user,
      {
        db: this.db,
        dashboards: this.dashboards,
        access: this.access,
        sources: this.sources,
        probes: this.probes,
        newId: randomUUID,
      },
      log,
    )
    return server
  }
}

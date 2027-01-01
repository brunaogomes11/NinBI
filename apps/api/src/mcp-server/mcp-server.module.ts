import { Module } from '@nestjs/common'
import { ConnectionsModule } from '../connections/connections.module'
import { DashboardAccessModule } from '../dashboard-access/dashboard-access.module'
import { DashboardsModule } from '../dashboards/dashboards.module'
import { OAuthModule } from '../oauth/oauth.module'
import { OrganizationsModule } from '../organizations/organizations.module'
import { QueriesModule } from '../queries/queries.module'
import { SchemaModule } from '../schema/schema.module'
import { McpHttpController } from './mcp-http.controller'
import { NinbiMcpServerFactory } from './ninbi-mcp-server'
import {
  DEFAULT_PROBE_BUDGET_MS,
  PROBE_BUDGET_MS,
  WidgetProbeService,
} from './widget-probe.service'

@Module({
  imports: [
    OAuthModule,
    OrganizationsModule,
    ConnectionsModule,
    SchemaModule,
    DashboardsModule,
    DashboardAccessModule,
    QueriesModule,
  ],
  controllers: [McpHttpController],
  providers: [
    NinbiMcpServerFactory,
    WidgetProbeService,
    { provide: PROBE_BUDGET_MS, useValue: DEFAULT_PROBE_BUDGET_MS },
  ],
})
export class McpServerModule {}

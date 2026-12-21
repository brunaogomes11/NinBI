import { Module } from '@nestjs/common'
import { ConnectionsModule } from '../connections/connections.module'
import { DashboardAccessModule } from '../dashboard-access/dashboard-access.module'
import { DashboardsModule } from '../dashboards/dashboards.module'
import { OAuthModule } from '../oauth/oauth.module'
import { QueriesModule } from '../queries/queries.module'
import { SchemaModule } from '../schema/schema.module'
import { McpHttpController } from './mcp-http.controller'
import { NinbiMcpServerFactory } from './ninbi-mcp-server'
import { WidgetProbeService } from './widget-probe.service'

@Module({
  imports: [
    OAuthModule,
    ConnectionsModule,
    SchemaModule,
    DashboardsModule,
    DashboardAccessModule,
    QueriesModule,
  ],
  controllers: [McpHttpController],
  providers: [NinbiMcpServerFactory, WidgetProbeService],
})
export class McpServerModule {}

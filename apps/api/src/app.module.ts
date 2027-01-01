import { Module } from '@nestjs/common'
import { AccountsModule } from './accounts/accounts.module'
import { AiModule } from './ai/ai.module'
import { AssistantModule } from './assistant/assistant.module'
import { AuthModule } from './auth/auth.module'
import { ClockModule } from './common/clock'
import { ConnectionsModule } from './connections/connections.module'
import { CryptoModule } from './crypto/crypto.module'
import { DashboardAccessModule } from './dashboard-access/dashboard-access.module'
import { DashboardsModule } from './dashboards/dashboards.module'
import { DatabaseModule } from './database/database.module'
import { FiltersModule } from './filters/filters.module'
import { HealthModule } from './health/health.module'
import { LimitsModule } from './limits/limits.module'
import { LlmModule } from './llm/llm.module'
import { MapConfigModule } from './map-config/map-config.module'
import { McpModule } from './mcp/mcp.module'
import { McpServerModule } from './mcp-server/mcp-server.module'
import { NetworkModule } from './network/network.module'
import { OAuthModule } from './oauth/oauth.module'
import { PlatformModule } from './platform/platform.module'
import { QueriesModule } from './queries/queries.module'
import { SchemaModule } from './schema/schema.module'
import { SharingModule } from './sharing/sharing.module'
import { SidebarModule } from './sidebar/sidebar.module'
import { SourcesModule } from './sources/sources.module'
import { TeamsModule } from './teams/teams.module'
import { UsersModule } from './users/users.module'
import { WebModule } from './web/web.module'

@Module({
  imports: [
    AccountsModule,
    PlatformModule,
    AiModule,
    AssistantModule,
    AuthModule,
    ClockModule,
    ConnectionsModule,
    CryptoModule,
    DashboardAccessModule,
    DashboardsModule,
    DatabaseModule,
    FiltersModule,
    HealthModule,
    LlmModule,
    MapConfigModule,
    McpModule,
    McpServerModule,
    NetworkModule,
    LimitsModule,
    OAuthModule,
    QueriesModule,
    SchemaModule,
    SharingModule,
    SourcesModule,
    SidebarModule,
    TeamsModule,
    UsersModule,
    WebModule,
  ],
})
export class AppModule {}

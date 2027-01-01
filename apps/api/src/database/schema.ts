import type {
  AssistantReplyDetails,
  DashboardFilter,
  McpCall,
  SidebarIcon,
  SidebarLayoutInput,
} from '@ninbi/contracts'
import { sql } from 'drizzle-orm'
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'

export const roleEnum = pgEnum('role', ['ADMIN', 'EDITOR', 'VIEWER'])
export const userStatusEnum = pgEnum('user_status', ['ACTIVE', 'DISABLED'])
export const schemaStatusEnum = pgEnum('schema_status', [
  'NEVER',
  'READING',
  'READY',
  'FAILED',
])
export const connectionTypeEnum = pgEnum('connection_type', [
  'NEO4J',
  'POSTGRES',
  'MYSQL',
  'SQLSERVER',
])
export const schemaElementKindEnum = pgEnum('schema_element_kind', [
  'LABEL',
  'RELATIONSHIP',
  'TABLE',
])
export const llmProviderEnum = pgEnum('llm_provider', [
  'OPENAI',
  'ANTHROPIC',
  'GOOGLE',
  'OLLAMA',
  'OPENAI_COMPATIBLE',
])
export const shareRecipientTypeEnum = pgEnum('share_recipient_type', [
  'USER',
  'TEAM',
  'EVERYONE',
])
export const sharePermissionEnum = pgEnum('share_permission', ['view', 'edit'])
export const assistantRoleEnum = pgEnum('assistant_role', ['USER', 'ASSISTANT'])

const timestamptz = (name: string) =>
  timestamp(name, { withTimezone: true, mode: 'date' })

/** Vazia depois de um `SET LOCAL`: sem o `nullif`, o cast de '' daria erro em vez de zero linhas (ORG-04). */
const currentOrganization = sql`nullif(current_setting('app.organization_id', true), '')::uuid`

/**
 * Organização dona da linha. O padrão é a da operação em curso: quem grava não a informa, e
 * sem organização definida a gravação falha (ORG-01, ORG-03).
 */
const organizationId = () =>
  uuid('organization_id').notNull().default(currentOrganization)

/** Só as linhas da organização em curso existem para o papel restrito (ORG-03). */
const organizationIsolation = () =>
  pgPolicy('organization_isolation', {
    using: sql`organization_id = ${currentOrganization}`,
    withCheck: sql`organization_id = ${currentOrganization}`,
  })

export const organizations = pgTable('organizations', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 80 }).notNull(),
  slug: varchar('slug', { length: 60 }).notNull().unique(),
  /** Quem a criou, para o limite por pessoa (TROCA-05); nulo na primeira da instalação. */
  createdBy: uuid('created_by').references((): AnyPgColumn => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamptz('created_at').notNull().defaultNow(),
  /** Fechada pelo operador (PLAT-02). */
  suspendedAt: timestamptz('suspended_at'),
  /** Fechada por um Admin, com o dia em que tudo será apagado (CONF-02). */
  deleteAfter: timestamptz('delete_after'),
})

/** Identidade da pessoa. Papel e situação são de cada organização: ver `memberships`. */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 120 }).notNull(),
    email: varchar('email', { length: 120 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    mustChangePassword: boolean('must_change_password')
      .notNull()
      .default(false),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('users_email_lower_uq').on(sql`lower(${table.email})`),
    // A conta só aparece para as organizações de que a pessoa é membro; `memberships` já é filtrada.
    pgPolicy('users_of_organization_select', {
      for: 'select',
      using: sql`exists (select 1 from memberships m where m.user_id = users.id)`,
    }),
  ],
)

/** Um usuário dentro de uma organização, com o papel e a situação dele ali. */
export const memberships = pgTable(
  'memberships',
  {
    organizationId: organizationId().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: roleEnum('role').notNull(),
    status: userStatusEnum('status').notNull().default('ACTIVE'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.userId] }),
    index('memberships_user_id_idx').on(table.userId),
    organizationIsolation(),
  ],
)

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tokenHash: text('token_hash').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamptz('created_at').notNull(),
    lastUsedAt: timestamptz('last_used_at').notNull(),
  },
  (table) => [index('sessions_user_id_idx').on(table.userId)],
)

export const loginThrottle = pgTable('login_throttle', {
  email: text('email').primaryKey(),
  failedCount: integer('failed_count').notNull(),
  windowStartedAt: timestamptz('window_started_at').notNull(),
  lockedUntil: timestamptz('locked_until'),
})

/** Cadastro ainda não confirmado. Não guarda senha: a conta só nasce depois do link (CONTA-01). */
export const signupRequests = pgTable(
  'signup_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 120 }).notNull(),
    email: varchar('email', { length: 120 }).notNull(),
    organizationName: varchar('organization_name', { length: 80 }).notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamptz('expires_at').notNull(),
    createdAt: timestamptz('created_at').notNull(),
  },
  (table) => [
    index('signup_requests_email_idx').on(sql`lower(${table.email})`),
    index('signup_requests_created_at_idx').on(table.createdAt),
  ],
)

/** Links de "Esqueci minha senha" (CONTA-07). */
export const passwordResets = pgTable(
  'password_resets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamptz('expires_at').notNull(),
  },
  (table) => [index('password_resets_user_id_idx').on(table.userId)],
)

/** Convites ainda não aceitos; aceitar ou cancelar apaga a linha (MEMB-01). */
export const invitations = pgTable(
  'invitations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: organizationId().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    email: varchar('email', { length: 120 }).notNull(),
    role: roleEnum('role').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    invitedBy: uuid('invited_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    expiresAt: timestamptz('expires_at').notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('invitations_email_lower_uq').on(
      table.organizationId,
      sql`lower(${table.email})`,
    ),
    organizationIsolation(),
  ],
)

export const connections = pgTable(
  'connections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: organizationId().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    name: varchar('name', { length: 80 }).notNull(),
    type: connectionTypeEnum('type').notNull().default('NEO4J'),
    uri: text('uri'),
    host: text('host'),
    port: integer('port'),
    ssl: boolean('ssl').notNull().default(false),
    database: varchar('database', { length: 120 }),
    username: varchar('username', { length: 120 }).notNull(),
    passwordEncrypted: text('password_encrypted').notNull(),
    schemaStatus: schemaStatusEnum('schema_status').notNull().default('NEVER'),
    schemaReadStartedAt: timestamptz('schema_read_started_at'),
    schemaError: text('schema_error'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (table) => [
    unique('connections_id_organization_uq').on(table.id, table.organizationId),
    uniqueIndex('connections_name_lower_uq').on(
      table.organizationId,
      sql`lower(${table.name})`,
    ),
    organizationIsolation(),
  ],
)

export const mcpConnections = pgTable(
  'mcp_connections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: organizationId().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    name: varchar('name', { length: 80 }).notNull(),
    endpoint: text('endpoint').notNull(),
    enabledTools: jsonb('enabled_tools')
      .$type<string[]>()
      .notNull()
      .default([]),
  },
  (table) => [
    unique('mcp_connections_id_organization_uq').on(
      table.id,
      table.organizationId,
    ),
    index('mcp_connections_organization_id_idx').on(table.organizationId),
    organizationIsolation(),
  ],
)

export const connectionSchemas = pgTable(
  'connection_schemas',
  {
    connectionId: uuid('connection_id').primaryKey(),
    organizationId: organizationId(),
    readAt: timestamptz('read_at').notNull(),
    document: jsonb('document').notNull(),
  },
  (table) => [
    foreignKey({
      name: 'connection_schemas_connection_fk',
      columns: [table.connectionId, table.organizationId],
      foreignColumns: [connections.id, connections.organizationId],
    }).onDelete('cascade'),
    organizationIsolation(),
  ],
)

export const schemaExampleOptOuts = pgTable(
  'schema_example_opt_outs',
  {
    connectionId: uuid('connection_id').notNull(),
    organizationId: organizationId(),
    elementKind: schemaElementKindEnum('element_kind').notNull(),
    elementName: text('element_name').notNull(),
    propertyName: text('property_name').notNull(),
  },
  (table) => [
    primaryKey({
      columns: [
        table.connectionId,
        table.elementKind,
        table.elementName,
        table.propertyName,
      ],
    }),
    foreignKey({
      name: 'schema_example_opt_outs_connection_fk',
      columns: [table.connectionId, table.organizationId],
      foreignColumns: [connections.id, connections.organizationId],
    }).onDelete('cascade'),
    organizationIsolation(),
  ],
)

export const dashboards = pgTable(
  'dashboards',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: organizationId().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    name: varchar('name', { length: 80 }).notNull(),
    icon: varchar('icon', { length: 40 }).$type<SidebarIcon>(),
    ownerId: uuid('owner_id').notNull(),
    connectionId: uuid('connection_id'),
    version: integer('version').notNull().default(1),
    filters: jsonb('filters').$type<DashboardFilter[]>().notNull().default([]),
    refreshIntervalSec: integer('refresh_interval_sec').notNull().default(0),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('dashboards_owner_id_idx').on(table.ownerId),
    index('dashboards_connection_id_idx').on(table.connectionId),
    index('dashboards_organization_id_idx').on(table.organizationId),
    unique('dashboards_id_organization_uq').on(table.id, table.organizationId),
    foreignKey({
      name: 'dashboards_owner_fk',
      columns: [table.organizationId, table.ownerId],
      foreignColumns: [memberships.organizationId, memberships.userId],
    }),
    foreignKey({
      name: 'dashboards_connection_fk',
      columns: [table.connectionId, table.organizationId],
      foreignColumns: [connections.id, connections.organizationId],
    }).onDelete('restrict'),
    organizationIsolation(),
  ],
)

export const dashboardTabs = pgTable(
  'dashboard_tabs',
  {
    id: uuid('id').primaryKey(),
    dashboardId: uuid('dashboard_id').notNull(),
    organizationId: organizationId(),
    name: varchar('name', { length: 40 }).notNull(),
    position: integer('position').notNull(),
  },
  (table) => [
    index('dashboard_tabs_dashboard_id_idx').on(table.dashboardId),
    unique('dashboard_tabs_id_organization_uq').on(
      table.id,
      table.organizationId,
    ),
    foreignKey({
      name: 'dashboard_tabs_dashboard_fk',
      columns: [table.dashboardId, table.organizationId],
      foreignColumns: [dashboards.id, dashboards.organizationId],
    }).onDelete('cascade'),
    organizationIsolation(),
  ],
)

export const widgets = pgTable(
  'widgets',
  {
    id: uuid('id').primaryKey(),
    dashboardId: uuid('dashboard_id').notNull(),
    organizationId: organizationId(),
    tabId: uuid('tab_id').notNull(),
    title: varchar('title', { length: 80 }).notNull(),
    cypher: text('cypher'),
    mcpConnectionId: uuid('mcp_connection_id'),
    mcpCall: jsonb('mcp_call').$type<Omit<McpCall, 'connectionId'>>(),
    visualization: varchar('visualization', { length: 40 })
      .notNull()
      .default('TABLE'),
    config: jsonb('config')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    x: integer('x').notNull(),
    y: integer('y').notNull(),
    w: integer('w').notNull(),
    h: integer('h').notNull(),
  },
  (table) => [
    index('widgets_dashboard_id_idx').on(table.dashboardId),
    index('widgets_tab_id_idx').on(table.tabId),
    foreignKey({
      name: 'widgets_dashboard_fk',
      columns: [table.dashboardId, table.organizationId],
      foreignColumns: [dashboards.id, dashboards.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'widgets_tab_fk',
      columns: [table.tabId, table.organizationId],
      foreignColumns: [dashboardTabs.id, dashboardTabs.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'widgets_mcp_connection_fk',
      columns: [table.mcpConnectionId, table.organizationId],
      foreignColumns: [mcpConnections.id, mcpConnections.organizationId],
    }).onDelete('restrict'),
    organizationIsolation(),
  ],
)

export const sidebarLayouts = pgTable(
  'sidebar_layouts',
  {
    organizationId: organizationId(),
    userId: uuid('user_id').notNull(),
    layout: jsonb('layout').$type<SidebarLayoutInput>().notNull(),
    updatedAt: timestamptz('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.userId] }),
    foreignKey({
      name: 'sidebar_layouts_member_fk',
      columns: [table.organizationId, table.userId],
      foreignColumns: [memberships.organizationId, memberships.userId],
    }).onDelete('cascade'),
    organizationIsolation(),
  ],
)

export const teams = pgTable(
  'teams',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: organizationId().references(() => organizations.id, {
      onDelete: 'cascade',
    }),
    name: varchar('name', { length: 40 }).notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (table) => [
    unique('teams_id_organization_uq').on(table.id, table.organizationId),
    uniqueIndex('teams_name_lower_uq').on(
      table.organizationId,
      sql`lower(${table.name})`,
    ),
    organizationIsolation(),
  ],
)

export const teamMembers = pgTable(
  'team_members',
  {
    teamId: uuid('team_id').notNull(),
    userId: uuid('user_id').notNull(),
    organizationId: organizationId(),
  },
  (table) => [
    primaryKey({ columns: [table.teamId, table.userId] }),
    index('team_members_user_id_idx').on(table.userId),
    foreignKey({
      name: 'team_members_team_fk',
      columns: [table.teamId, table.organizationId],
      foreignColumns: [teams.id, teams.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'team_members_member_fk',
      columns: [table.organizationId, table.userId],
      foreignColumns: [memberships.organizationId, memberships.userId],
    }).onDelete('cascade'),
    organizationIsolation(),
  ],
)

export const dashboardShares = pgTable(
  'dashboard_shares',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    dashboardId: uuid('dashboard_id').notNull(),
    organizationId: organizationId(),
    recipientType: shareRecipientTypeEnum('recipient_type').notNull(),
    userId: uuid('user_id'),
    teamId: uuid('team_id'),
    recipientKey: varchar('recipient_key', { length: 60 }).notNull(),
    permission: sharePermissionEnum('permission').notNull(),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('dashboard_shares_recipient_uq').on(
      table.dashboardId,
      table.recipientKey,
    ),
    index('dashboard_shares_user_id_idx').on(table.userId),
    index('dashboard_shares_team_id_idx').on(table.teamId),
    foreignKey({
      name: 'dashboard_shares_dashboard_fk',
      columns: [table.dashboardId, table.organizationId],
      foreignColumns: [dashboards.id, dashboards.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'dashboard_shares_member_fk',
      columns: [table.organizationId, table.userId],
      foreignColumns: [memberships.organizationId, memberships.userId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'dashboard_shares_team_fk',
      columns: [table.teamId, table.organizationId],
      foreignColumns: [teams.id, teams.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'dashboard_shares_created_by_fk',
      columns: [table.organizationId, table.createdBy],
      foreignColumns: [memberships.organizationId, memberships.userId],
    }),
    organizationIsolation(),
    check(
      'dashboard_shares_recipient_ck',
      sql`(${table.recipientType} = 'USER' and ${table.userId} is not null and ${table.teamId} is null) or (${table.recipientType} = 'TEAM' and ${table.teamId} is not null and ${table.userId} is null) or (${table.recipientType} = 'EVERYONE' and ${table.userId} is null and ${table.teamId} is null)`,
    ),
  ],
)

export const llmSettings = pgTable(
  'llm_settings',
  {
    organizationId: organizationId()
      .primaryKey()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    provider: llmProviderEnum('provider').notNull(),
    model: varchar('model', { length: 200 }).notNull(),
    baseUrl: text('base_url'),
    apiKeyEncrypted: text('api_key_encrypted'),
    apiKeyLast4: varchar('api_key_last4', { length: 4 }),
    updatedBy: uuid('updated_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    updatedAt: timestamptz('updated_at').notNull(),
  },
  () => [organizationIsolation()],
)

export const assistantMessages = pgTable(
  'assistant_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    seq: bigint('seq', { mode: 'number' }).generatedAlwaysAsIdentity(),
    dashboardId: uuid('dashboard_id').notNull(),
    organizationId: organizationId(),
    userId: uuid('user_id').notNull(),
    role: assistantRoleEnum('role').notNull(),
    text: text('text').notNull(),
    details: jsonb('details').$type<AssistantReplyDetails>(),
    createdAt: timestamptz('created_at').notNull(),
  },
  (table) => [
    index('assistant_messages_dashboard_user_seq_idx').on(
      table.dashboardId,
      table.userId,
      table.seq,
    ),
    foreignKey({
      name: 'assistant_messages_dashboard_fk',
      columns: [table.dashboardId, table.organizationId],
      foreignColumns: [dashboards.id, dashboards.organizationId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'assistant_messages_member_fk',
      columns: [table.organizationId, table.userId],
      foreignColumns: [memberships.organizationId, memberships.userId],
    }).onDelete('cascade'),
    organizationIsolation(),
  ],
)

export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert
export type Membership = typeof memberships.$inferSelect
export type SessionRow = typeof sessions.$inferSelect
export type ConnectionRow = typeof connections.$inferSelect
export type DashboardRow = typeof dashboards.$inferSelect
export type WidgetRow = typeof widgets.$inferSelect
export type LlmSettingsRow = typeof llmSettings.$inferSelect
export type TeamRow = typeof teams.$inferSelect
export type DashboardShareRow = typeof dashboardShares.$inferSelect
export type AssistantMessageRow = typeof assistantMessages.$inferSelect

export const oauthClientKindEnum = pgEnum('oauth_client_kind', [
  'DYNAMIC',
  'METADATA_DOCUMENT',
])
export const oauthTokenKindEnum = pgEnum('oauth_token_kind', [
  'ACCESS',
  'REFRESH',
])

/** Cliente OAuth do MCP: registro dinâmico (UUID) ou Client ID Metadata Document (URL https). */
export const oauthClients = pgTable('oauth_clients', {
  id: text('id').primaryKey(),
  kind: oauthClientKindEnum('kind').notNull(),
  name: varchar('name', { length: 100 }).notNull(),
  redirectUris: jsonb('redirect_uris').$type<string[]>().notNull(),
  metadataFetchedAt: timestamptz('metadata_fetched_at'),
  createdAt: timestamptz('created_at').notNull(),
})

/** Autorização de um usuário a um cliente: o "aplicativo autorizado" (MCPS-08). */
export const oauthGrants = pgTable(
  'oauth_grants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    organizationId: organizationId(),
    userId: uuid('user_id').notNull(),
    clientId: text('client_id')
      .notNull()
      .references(() => oauthClients.id, { onDelete: 'cascade' }),
    createdAt: timestamptz('created_at').notNull(),
    lastUsedAt: timestamptz('last_used_at'),
    revokedAt: timestamptz('revoked_at'),
  },
  (table) => [
    uniqueIndex('oauth_grants_active_uq')
      .on(table.organizationId, table.userId, table.clientId)
      .where(sql`${table.revokedAt} IS NULL`),
    index('oauth_grants_user_id_idx').on(table.userId),
    foreignKey({
      name: 'oauth_grants_member_fk',
      columns: [table.organizationId, table.userId],
      foreignColumns: [memberships.organizationId, memberships.userId],
    }).onDelete('cascade'),
    organizationIsolation(),
  ],
)

export const oauthCodes = pgTable('oauth_codes', {
  codeHash: text('code_hash').primaryKey(),
  grantId: uuid('grant_id')
    .notNull()
    .references(() => oauthGrants.id, { onDelete: 'cascade' }),
  redirectUri: text('redirect_uri').notNull(),
  codeChallenge: text('code_challenge').notNull(),
  resource: text('resource').notNull(),
  expiresAt: timestamptz('expires_at').notNull(),
  usedAt: timestamptz('used_at'),
})

export const oauthTokens = pgTable(
  'oauth_tokens',
  {
    tokenHash: text('token_hash').primaryKey(),
    grantId: uuid('grant_id')
      .notNull()
      .references(() => oauthGrants.id, { onDelete: 'cascade' }),
    kind: oauthTokenKindEnum('kind').notNull(),
    resource: text('resource').notNull(),
    expiresAt: timestamptz('expires_at').notNull(),
    replacedAt: timestamptz('replaced_at'),
    createdAt: timestamptz('created_at').notNull(),
  },
  (table) => [index('oauth_tokens_grant_id_idx').on(table.grantId)],
)

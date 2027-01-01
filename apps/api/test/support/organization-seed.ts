import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import type { CryptoService } from '../../src/crypto/crypto.service'
import type { AppDatabase } from '../../src/database/database.module'
import {
  assistantMessages,
  connectionSchemas,
  dashboards,
  dashboardTabs,
  invitations,
  llmSettings,
  mcpConnections,
  oauthClients,
  oauthGrants,
  organizations,
  schemaExampleOptOuts,
  sidebarLayouts,
  widgets,
} from '../../src/database/schema'
import { TEST_ORGANIZATION_ID, useOrganization } from '../db'
import {
  createConnection,
  createDashboard,
  createShare,
  createTeam,
  createUser,
} from '../factories'

const NOW = new Date('2026-01-01T12:00:00Z')

/**
 * Outra organização com um recurso de cada tipo. Todo nome gravado contém `label`, para um
 * teste achar qualquer vazamento procurando o texto na resposta.
 */
export async function seedOrganization(
  db: AppDatabase,
  crypto: Pick<CryptoService, 'encrypt'>,
  label: string,
) {
  const [organization] = await db
    .insert(organizations)
    .values({ name: label, slug: label })
    .returning()
  if (!organization) throw new Error('organização não inserida')
  await useOrganization(db, organization.id)
  try {
    const admin = await createUser(db, {
      name: `${label} admin`,
      email: `${label}-admin@x.com`,
      role: 'ADMIN',
    })
    const member = await createUser(db, {
      name: `${label} membro`,
      email: `${label}-membro@x.com`,
    })
    const connection = await createConnection(db, crypto as CryptoService, {
      name: `${label} conexao`,
    })
    await db.insert(connectionSchemas).values({
      connectionId: connection.id,
      readAt: NOW,
      document: { labels: [], relationshipTypes: [] },
    })
    await db.insert(schemaExampleOptOuts).values({
      connectionId: connection.id,
      elementKind: 'LABEL',
      elementName: label,
      propertyName: 'nome',
    })
    const [mcpConnection] = await db
      .insert(mcpConnections)
      .values({
        name: `${label} mcp`,
        endpoint: 'https://mcp.exemplo/mcp',
        enabledTools: ['tickets'],
      })
      .returning()
    if (!mcpConnection) throw new Error('conexão MCP não inserida')
    const dashboard = await createDashboard(db, {
      ownerId: admin.id,
      connectionId: connection.id,
      name: `${label} painel`,
    })
    const filterId = randomUUID()
    await db
      .update(dashboards)
      .set({
        filters: [
          {
            id: filterId,
            type: 'SELECT',
            label,
            parameter: 'p',
            options: { source: 'STATIC', values: [label] },
          },
        ] as never,
      })
      .where(eq(dashboards.id, dashboard.id))
    const tabId = randomUUID()
    const widgetId = randomUUID()
    await db.insert(dashboardTabs).values({
      id: tabId,
      dashboardId: dashboard.id,
      name: label,
      position: 0,
    })
    await db.insert(widgets).values({
      id: widgetId,
      dashboardId: dashboard.id,
      tabId,
      title: `${label} widget`,
      cypher: 'MATCH (n) RETURN n',
      x: 0,
      y: 0,
      w: 4,
      h: 4,
    })
    const team = await createTeam(db, {
      name: `${label} equipe`,
      memberIds: [member.id],
    })
    const share = await createShare(db, {
      dashboardId: dashboard.id,
      recipient: { type: 'EVERYONE' },
      permission: 'edit',
      createdBy: admin.id,
    })
    await db.insert(llmSettings).values({
      provider: 'OPENAI',
      model: `${label}-modelo`,
      apiKeyEncrypted: crypto.encrypt(`${label}-chave`),
      apiKeyLast4: 'have',
      updatedAt: NOW,
    })
    await db.insert(sidebarLayouts).values({
      userId: admin.id,
      layout: { items: [{ type: 'dashboard', id: dashboard.id }] },
      updatedAt: NOW,
    })
    await db.insert(assistantMessages).values({
      dashboardId: dashboard.id,
      userId: admin.id,
      role: 'USER',
      text: `${label} pergunta`,
      createdAt: NOW,
    })
    await db.insert(oauthClients).values({
      id: randomUUID(),
      kind: 'DYNAMIC',
      name: `${label} aplicativo`,
      redirectUris: [],
      createdAt: NOW,
    })
    const [client] = await db.select().from(oauthClients)
    const [grant] = await db
      .insert(oauthGrants)
      .values({
        userId: admin.id,
        clientId: client?.id as string,
        createdAt: NOW,
      })
      .returning()
    if (!grant) throw new Error('grant não inserido')
    const [invitation] = await db
      .insert(invitations)
      .values({
        email: `convite-${label}@x.com`,
        role: 'VIEWER',
        tokenHash: `convite-${label}`,
        invitedBy: admin.id,
        expiresAt: NOW,
      })
      .returning()
    if (!invitation) throw new Error('convite não inserido')
    return {
      organizationId: organization.id,
      admin,
      member,
      ids: {
        organization: organization.id,
        user: member.id,
        connection: connection.id,
        mcpConnection: mcpConnection.id,
        dashboard: dashboard.id,
        filter: filterId,
        tab: tabId,
        widget: widgetId,
        team: team.id,
        share: share.id,
        grant: grant.id,
        invitation: invitation.id,
      },
    }
  } finally {
    await useOrganization(db, TEST_ORGANIZATION_ID)
  }
}

export type ResourceIds = Awaited<ReturnType<typeof seedOrganization>>['ids']

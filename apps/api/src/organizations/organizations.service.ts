import { randomInt } from 'node:crypto'
import { Inject, Injectable } from '@nestjs/common'
import {
  MESSAGES,
  type OrganizationDto,
  RESERVED_SLUGS,
  type SessionUserDto,
  slugOf,
} from '@ninbi/contracts'
import { and, count, eq } from 'drizzle-orm'
import {
  ACCOUNT_CONFIG,
  type AccountConfig,
  canCreateOrganizations,
  isPlatformAdmin,
} from '../accounts/account-config'
import { oldestMembership } from '../auth/membership-order'
import type { Account, SessionUser } from '../auth/session.service'
import { AppError } from '../common/app-error'
import { loadTenantSite } from '../config/env'
import { type AppDatabase, SYSTEM_DB } from '../database/database.module'
import { memberships, organizations, users } from '../database/schema'
import { assertOpen, blockOf } from './organization-block'

export const MAX_ORGANIZATIONS_PER_USER = Symbol('MAX_ORGANIZATIONS_PER_USER')

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const SLUG_ATTEMPTS = 5

/** As organizações vistas pela pessoa: de quais ela é membro e a criação de uma nova. */
@Injectable()
export class OrganizationsService {
  constructor(
    @Inject(SYSTEM_DB) private readonly db: AppDatabase,
    @Inject(MAX_ORGANIZATIONS_PER_USER) private readonly maxPerUser: number,
    @Inject(ACCOUNT_CONFIG) private readonly config: AccountConfig,
  ) {}

  /** O que a tela sabe da sessão: a pessoa e as organizações em que ela está ativa. */
  async sessionOf(account: Account): Promise<SessionUserDto> {
    const rows = await this.db
      .select({
        id: organizations.id,
        name: organizations.name,
        slug: organizations.slug,
        role: memberships.role,
        suspendedAt: organizations.suspendedAt,
        deleteAfter: organizations.deleteAfter,
      })
      .from(memberships)
      .innerJoin(
        organizations,
        eq(organizations.id, memberships.organizationId),
      )
      .where(
        and(
          eq(memberships.userId, account.id),
          eq(memberships.status, 'ACTIVE'),
        ),
      )
      .orderBy(...oldestMembership)
    const { id, name, email, mustChangePassword } = account
    const site = loadTenantSite()
    return {
      id,
      name,
      email,
      mustChangePassword,
      organizations: rows.map(({ suspendedAt, deleteAfter, ...row }) => {
        const blocked = blockOf({ suspendedAt, deleteAfter })
        return blocked ? { ...row, blocked } : row
      }),
      ...(site && { siteUrl: site.url }),
      ...(isPlatformAdmin(this.config, account) && { platformAdmin: true }),
      ...(canCreateOrganizations(this.config, account) && {
        canCreateOrganizations: true,
      }),
    }
  }

  /**
   * A pessoa dentro da organização. A inexistente e a de que ela não é membro ativo respondem
   * igual, para não revelar quais existem (TROCA-04).
   */
  async memberIn(
    account: Account,
    organizationId: string | undefined,
    /** A organização do subdomínio aberto; precisa ser a mesma. */
    address?: { slug: string | null },
  ): Promise<SessionUser> {
    const [member] =
      organizationId && UUID_PATTERN.test(organizationId)
        ? await this.db
            .select({
              role: memberships.role,
              slug: organizations.slug,
              suspendedAt: organizations.suspendedAt,
              deleteAfter: organizations.deleteAfter,
            })
            .from(memberships)
            .innerJoin(
              organizations,
              eq(organizations.id, memberships.organizationId),
            )
            .where(
              and(
                eq(memberships.organizationId, organizationId),
                eq(memberships.userId, account.id),
                eq(memberships.status, 'ACTIVE'),
              ),
            )
        : []
    if (
      !organizationId ||
      !member ||
      (address && address.slug !== member.slug)
    ) {
      throw new AppError(
        404,
        'ORGANIZATION_NOT_FOUND',
        MESSAGES.organizationNotFound,
      )
    }
    assertOpen(member)
    return { ...account, organizationId, role: member.role }
  }

  /** Recusa a organização suspensa ou em exclusão, para quem chega sem `memberIn`, como o MCP. */
  async assertOpen(organizationId: string): Promise<void> {
    const [row] = await this.db
      .select({
        suspendedAt: organizations.suspendedAt,
        deleteAfter: organizations.deleteAfter,
      })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
    if (row) assertOpen(row)
  }

  /** Cria a organização com a pessoa como Admin (TROCA-05). */
  async create(account: Account, name: string): Promise<OrganizationDto> {
    if (!canCreateOrganizations(this.config, account)) {
      throw new AppError(403, 'FORBIDDEN', MESSAGES.organizationCreationClosed)
    }
    const userId = account.id
    return this.db.transaction(async (tx) => {
      // Segura a conta: dois pedidos simultâneos não passam juntos pelo limite.
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, userId))
        .for('update')
      const [created] = await tx
        .select({ total: count() })
        .from(organizations)
        .where(eq(organizations.createdBy, userId))
      if ((created?.total ?? 0) >= this.maxPerUser) {
        throw new AppError(
          409,
          'ORGANIZATION_LIMIT_REACHED',
          MESSAGES.organizationLimitReached(this.maxPerUser),
        )
      }
      return this.insertFor(tx, userId, name)
    })
  }

  /** A organização e a pessoa como Admin, dentro da transação de quem chama. */
  async insertFor(
    tx: Pick<AppDatabase, 'insert'>,
    userId: string,
    name: string,
  ): Promise<OrganizationDto> {
    const organization = await insertWithFreeSlug(tx, name, userId)
    await tx.insert(memberships).values({
      organizationId: organization.id,
      userId,
      role: 'ADMIN',
    })
    return { ...organization, role: 'ADMIN' }
  }
}

/**
 * O slug repetido ganha um número ao acaso, e não o próximo da fila: contar diria quantas
 * organizações têm aquele nome.
 */
async function insertWithFreeSlug(
  tx: Pick<AppDatabase, 'insert'>,
  name: string,
  createdBy: string,
): Promise<Omit<OrganizationDto, 'role'>> {
  const base = slugOf(name)
  for (let attempt = 0; attempt < SLUG_ATTEMPTS; attempt++) {
    if (attempt === 0 && RESERVED_SLUGS.includes(base)) continue
    const slug = attempt === 0 ? base : `${base}-${randomInt(1_000, 1_000_000)}`
    const [row] = await tx
      .insert(organizations)
      .values({ name, slug, createdBy })
      .onConflictDoNothing()
      .returning()
    if (row) return { id: row.id, name: row.name, slug: row.slug }
  }
  throw new Error('nenhum slug livre para a organização')
}

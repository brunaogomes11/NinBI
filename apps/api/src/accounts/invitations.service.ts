import { Inject, Injectable } from '@nestjs/common'
import {
  type InvitationDto,
  MESSAGES,
  type NewInvitationInput,
  type SentInvitationDto,
} from '@ninbi/contracts'
import { desc, eq } from 'drizzle-orm'
import type { SessionUser } from '../auth/session.service'
import { AppError } from '../common/app-error'
import { Clock } from '../common/clock'
import { hashToken, randomToken } from '../common/tokens'
import { type AppDatabase, DB } from '../database/database.module'
import {
  invitations,
  memberships,
  organizations,
  users,
} from '../database/schema'
import { OrganizationLimits } from '../limits/organization-limits'
import { AccountEmails } from './account-emails'
import { LinkLimits } from './link-limits'
import { sameEmail } from './links'

export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000

const UUID_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

type Invitation = typeof invitations.$inferSelect

/** Os convites que o Admin envia e acompanha na organização atual (MEMB-01). */
@Injectable()
export class InvitationsService {
  constructor(
    @Inject(OrganizationLimits) private readonly room: OrganizationLimits,
    @Inject(DB) private readonly db: AppDatabase,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(AccountEmails) private readonly emails: AccountEmails,
    @Inject(LinkLimits) private readonly limits: LinkLimits,
  ) {}

  async list(): Promise<InvitationDto[]> {
    const rows = await this.db
      .select()
      .from(invitations)
      .orderBy(desc(invitations.createdAt), desc(invitations.id))
    return rows.map(toDto)
  }

  async create(
    admin: SessionUser,
    input: NewInvitationInput,
  ): Promise<SentInvitationDto> {
    // Só enxerga membros daqui: não diz se o e-mail tem conta em outra organização.
    const [member] = await this.db
      .select({ id: users.id })
      .from(users)
      .innerJoin(memberships, eq(memberships.userId, users.id))
      .where(sameEmail(users.email, input.email))
    if (member) {
      throw new AppError(409, 'ALREADY_MEMBER', MESSAGES.alreadyMember)
    }
    this.limits.assertOrganization(admin.organizationId)
    const token = randomToken()
    const [created] = await this.db.transaction(async (tx) => {
      await this.room.assertRoomToInvite(tx, admin.organizationId)
      return tx
        .insert(invitations)
        .values({ ...input, ...this.freshLink(token), invitedBy: admin.id })
        .onConflictDoNothing()
        .returning()
    })
    if (!created) {
      throw new AppError(409, 'INVITATION_EXISTS', MESSAGES.invitationExists)
    }
    return this.deliver(admin, created, token)
  }

  /** Troca o link: o anterior deixa de valer, e o prazo recomeça. */
  async resend(admin: SessionUser, id: string): Promise<SentInvitationDto> {
    if (!UUID_PATTERN.test(id)) throw notFound()
    this.limits.assertOrganization(admin.organizationId)
    const token = randomToken()
    const [updated] = await this.db.transaction(async (tx) => {
      await this.room.lockMembers(tx, admin.organizationId)
      const [current] = await tx
        .select({ expiresAt: invitations.expiresAt })
        .from(invitations)
        .where(eq(invitations.id, id))
      if (!current) throw notFound()
      // O convite vencido tinha liberado o lugar; o válido continua com o dele.
      if (current.expiresAt <= this.clock.now()) {
        await this.room.assertRoomToInvite(tx, admin.organizationId, id)
      }
      return tx
        .update(invitations)
        .set({ ...this.freshLink(token), invitedBy: admin.id })
        .where(eq(invitations.id, id))
        .returning()
    })
    if (!updated) throw notFound()
    return this.deliver(admin, updated, token)
  }

  async cancel(id: string): Promise<void> {
    const [deleted] = UUID_PATTERN.test(id)
      ? await this.db
          .delete(invitations)
          .where(eq(invitations.id, id))
          .returning()
      : []
    if (!deleted) throw notFound()
  }

  private freshLink(token: string) {
    return {
      tokenHash: hashToken(token),
      expiresAt: new Date(this.clock.now().getTime() + INVITATION_TTL_MS),
    }
  }

  private async deliver(
    admin: SessionUser,
    invitation: Invitation,
    token: string,
  ): Promise<SentInvitationDto> {
    const [organization] = await this.db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, admin.organizationId))
    if (!organization) throw new Error('organização do convite não encontrada')
    const emailSent = await this.emails.invitation(invitation.email, {
      token,
      organizationName: organization.name,
      invitedBy: admin.name,
      role: invitation.role,
    })
    return { ...toDto(invitation), emailSent }
  }
}

function toDto({ id, email, role, expiresAt }: Invitation): InvitationDto {
  return { id, email, role, expiresAt: expiresAt.toISOString() }
}

function notFound(): AppError {
  return new AppError(404, 'INVITATION_NOT_FOUND', MESSAGES.invitationNotFound)
}

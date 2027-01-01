import { Inject, Injectable } from '@nestjs/common'
import {
  type InvitationLinkDto,
  type InvitationSignupInput,
  MESSAGES,
  type OrganizationDto,
  type SessionUserDto,
} from '@ninbi/contracts'
import { and, eq, gt } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { PasswordHasher } from '../auth/password-hasher'
import { type Account, SessionService } from '../auth/session.service'
import { AppError } from '../common/app-error'
import { Clock } from '../common/clock'
import { hashToken } from '../common/tokens'
import { type AppDatabase, SYSTEM_DB } from '../database/database.module'
import {
  invitations,
  memberships,
  organizations,
  users,
} from '../database/schema'
import { OrganizationLimits } from '../limits/organization-limits'
import { assertOpen } from '../organizations/organization-block'
import { OrganizationsService } from '../organizations/organizations.service'
import { insertAccount, linkInvalid, sameEmail } from './links'

type Transaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0]

/** O convite visto por quem recebeu o link, que ainda não é da organização (MEMB-02, MEMB-03). */
@Injectable()
export class InvitationLinksService {
  constructor(
    @Inject(SYSTEM_DB) private readonly db: AppDatabase,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(PasswordHasher) private readonly hasher: PasswordHasher,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(OrganizationsService)
    private readonly organizations: OrganizationsService,
    @Inject(OrganizationLimits) private readonly limits: OrganizationLimits,
  ) {}

  async link(token: string): Promise<InvitationLinkDto> {
    const inviter = alias(users, 'inviter')
    const [row] = await this.db
      .select({
        email: invitations.email,
        role: invitations.role,
        organizationName: organizations.name,
        invitedBy: inviter.name,
        suspendedAt: organizations.suspendedAt,
        deleteAfter: organizations.deleteAfter,
      })
      .from(invitations)
      .innerJoin(
        organizations,
        eq(organizations.id, invitations.organizationId),
      )
      .leftJoin(inviter, eq(inviter.id, invitations.invitedBy))
      .where(this.validLink(token))
    if (!row) throw linkInvalid()
    const { suspendedAt, deleteAfter, ...invitation } = row
    assertOpen({ suspendedAt, deleteAfter })
    const account = await this.accountWith(row.email)
    return { ...invitation, hasAccount: account !== undefined }
  }

  /** Quem já tem conta aceita dentro dela. */
  async accept(account: Account, token: string): Promise<OrganizationDto> {
    const { email } = await this.link(token)
    if (email.toLowerCase() !== account.email.toLowerCase()) {
      throw new AppError(
        403,
        'INVITATION_OTHER_EMAIL',
        MESSAGES.invitationOtherEmail,
      )
    }
    const organizationId = await this.db.transaction((tx) =>
      this.join(tx, token, account.id),
    )
    const { organizations: joined } =
      await this.organizations.sessionOf(account)
    const organization = joined.find((item) => item.id === organizationId)
    if (!organization) throw linkInvalid()
    return organization
  }

  /** Quem não tem conta a cria pelo próprio convite: abrir o link já confirma o e-mail. */
  async signup(
    input: InvitationSignupInput,
  ): Promise<{ user: SessionUserDto; token: string }> {
    const { email, hasAccount } = await this.link(input.token)
    if (hasAccount) throw emailTaken()
    const passwordHash = await this.hasher.hash(input.password)
    const user = await this.db.transaction(async (tx) => {
      const created = await insertAccount(tx, {
        name: input.name,
        email,
        passwordHash,
      })
      if (!created) throw emailTaken()
      await this.join(tx, input.token, created.id)
      return created
    })
    const { token } = await this.sessions.create(user.id)
    return { token, user: await this.organizations.sessionOf(user) }
  }

  /** Gasta o convite e devolve a organização; quem já é membro fica como está. */
  private async join(
    tx: Transaction,
    token: string,
    userId: string,
  ): Promise<string> {
    const [target] = await tx
      .select({
        organizationId: invitations.organizationId,
        suspendedAt: organizations.suspendedAt,
        deleteAfter: organizations.deleteAfter,
      })
      .from(invitations)
      .innerJoin(
        organizations,
        eq(organizations.id, invitations.organizationId),
      )
      .where(this.validLink(token))
    if (!target) throw linkInvalid()
    assertOpen(target)
    const [member] = await tx
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.organizationId, target.organizationId),
          eq(memberships.userId, userId),
        ),
      )
    // Antes de gastar o convite: a trava do limite vem primeiro, como em quem convida.
    if (!member) await this.limits.assertRoomToJoin(tx, target.organizationId)
    const [invitation] = await tx
      .delete(invitations)
      .where(this.validLink(token))
      .returning()
    if (!invitation) throw linkInvalid()
    const { organizationId, role } = invitation
    await tx
      .insert(memberships)
      .values({ organizationId, userId, role })
      .onConflictDoNothing()
    return organizationId
  }

  private async accountWith(email: string) {
    const [account] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(sameEmail(users.email, email))
    return account
  }

  private validLink(token: string) {
    return and(
      eq(invitations.tokenHash, hashToken(token)),
      gt(invitations.expiresAt, this.clock.now()),
    )
  }
}

function emailTaken(): AppError {
  return new AppError(409, 'EMAIL_TAKEN', MESSAGES.emailTaken)
}

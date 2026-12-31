import { Inject, Injectable } from '@nestjs/common'
import type {
  SessionUserDto,
  SignupCompleteInput,
  SignupInput,
  SignupLinkDto,
} from '@ninbi/contracts'
import { and, eq, gt, lt } from 'drizzle-orm'
import { PasswordHasher } from '../auth/password-hasher'
import { SessionService } from '../auth/session.service'
import { Clock } from '../common/clock'
import { hashToken, randomToken } from '../common/tokens'
import { type AppDatabase, SYSTEM_DB } from '../database/database.module'
import { signupRequests, users } from '../database/schema'
import { OrganizationsService } from '../organizations/organizations.service'
import { ACCOUNT_CONFIG, type AccountConfig } from './account-config'
import { AccountEmails } from './account-emails'
import { LinkLimits } from './link-limits'
import { insertAccount, linkInvalid, lockEmail, sameEmail } from './links'

export const SIGNUP_LINK_TTL_MS = 24 * 60 * 60 * 1000
export const SIGNUP_REQUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000

/** "Criar conta": pedido, link por e-mail e só então a conta e a organização (CONTA-01 a CONTA-05). */
@Injectable()
export class SignupService {
  constructor(
    @Inject(SYSTEM_DB) private readonly db: AppDatabase,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ACCOUNT_CONFIG) private readonly config: AccountConfig,
    @Inject(AccountEmails) private readonly emails: AccountEmails,
    @Inject(LinkLimits) private readonly limits: LinkLimits,
    @Inject(PasswordHasher) private readonly hasher: PasswordHasher,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(OrganizationsService)
    private readonly organizations: OrganizationsService,
  ) {}

  async request(input: SignupInput): Promise<void> {
    if (
      !this.accepts(input.email) ||
      !this.limits.takeEmail('signup', input.email)
    ) {
      return
    }
    const [existing] = await this.db
      .select({ email: users.email })
      .from(users)
      .where(sameEmail(users.email, input.email))
    if (existing) {
      await this.emails.accountExists(existing.email)
      return
    }
    const token = randomToken()
    const now = this.clock.now()
    await this.db.insert(signupRequests).values({
      ...input,
      tokenHash: hashToken(token),
      createdAt: now,
      expiresAt: new Date(now.getTime() + SIGNUP_LINK_TTL_MS),
    })
    await this.emails.signup(input.email, token)
  }

  /** Abrir o link só consulta: filtros de e-mail abrem links sozinhos (CONTA-03). */
  async link(token: string): Promise<SignupLinkDto> {
    const [request] = await this.db
      .select({
        email: signupRequests.email,
        organizationName: signupRequests.organizationName,
      })
      .from(signupRequests)
      .where(this.validLink(token))
    if (!request) throw linkInvalid()
    return request
  }

  async complete(
    input: SignupCompleteInput,
  ): Promise<{ user: SessionUserDto; token: string }> {
    // Recusa o link ruim antes de gastar o scrypt.
    const { email } = await this.link(input.token)
    const passwordHash = await this.hasher.hash(input.password)
    const user = await this.db.transaction(async (tx) => {
      await lockEmail(tx, email)
      // Gasta o link: de dois envios simultâneos, o segundo não acha mais a linha.
      const [request] = await tx
        .delete(signupRequests)
        .where(this.validLink(input.token))
        .returning()
      if (!request) throw linkInvalid()
      const created = await insertAccount(tx, {
        name: request.name,
        email: request.email,
        passwordHash,
      })
      if (!created) throw linkInvalid()
      await this.organizations.insertFor(
        tx,
        created.id,
        request.organizationName,
      )
      return created
    })
    const { token } = await this.sessions.create(user.id)
    return { token, user: await this.organizations.sessionOf(user) }
  }

  /** Pedidos não confirmados saem do banco depois de 7 dias (CONTA-05). */
  async purge(): Promise<void> {
    const limit = new Date(this.clock.now().getTime() - SIGNUP_REQUEST_TTL_MS)
    await this.db
      .delete(signupRequests)
      .where(lt(signupRequests.createdAt, limit))
  }

  private accepts(email: string): boolean {
    return (
      this.config.signupEnabled ||
      this.config.platformAdmins.includes(email.toLowerCase())
    )
  }

  private validLink(token: string) {
    return and(
      eq(signupRequests.tokenHash, hashToken(token)),
      gt(signupRequests.expiresAt, this.clock.now()),
    )
  }
}

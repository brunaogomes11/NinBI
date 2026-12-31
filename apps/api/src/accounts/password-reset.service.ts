import { Inject, Injectable } from '@nestjs/common'
import type {
  PasswordResetCompleteInput,
  PasswordResetLinkDto,
} from '@ninbi/contracts'
import { and, eq, gt, lte } from 'drizzle-orm'
import { LoginThrottleService } from '../auth/login-throttle.service'
import { PasswordHasher } from '../auth/password-hasher'
import { discardPasswordResets } from '../auth/password-resets'
import { SessionService } from '../auth/session.service'
import { Clock } from '../common/clock'
import { hashToken, randomToken } from '../common/tokens'
import { type AppDatabase, SYSTEM_DB } from '../database/database.module'
import { passwordResets, users } from '../database/schema'
import { OAuthGrantsService } from '../oauth/oauth-grants.service'
import { AccountEmails } from './account-emails'
import { LinkLimits } from './link-limits'
import { linkInvalid, sameEmail } from './links'

export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000

/** "Esqueci minha senha" (CONTA-07). */
@Injectable()
export class PasswordResetService {
  constructor(
    @Inject(SYSTEM_DB) private readonly db: AppDatabase,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(AccountEmails) private readonly emails: AccountEmails,
    @Inject(LinkLimits) private readonly limits: LinkLimits,
    @Inject(PasswordHasher) private readonly hasher: PasswordHasher,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(OAuthGrantsService) private readonly grants: OAuthGrantsService,
    @Inject(LoginThrottleService)
    private readonly throttle: LoginThrottleService,
  ) {}

  async request(email: string): Promise<void> {
    if (!this.limits.takeEmail('passwordReset', email)) return
    const [user] = await this.db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(sameEmail(users.email, email))
    if (!user) return
    const token = randomToken()
    await this.db.insert(passwordResets).values({
      userId: user.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(this.clock.now().getTime() + PASSWORD_RESET_TTL_MS),
    })
    await this.emails.passwordReset(user.email, token)
  }

  async link(token: string): Promise<PasswordResetLinkDto> {
    const [row] = await this.db
      .select({ email: users.email })
      .from(passwordResets)
      .innerJoin(users, eq(users.id, passwordResets.userId))
      .where(this.validLink(token))
    if (!row) throw linkInvalid()
    return row
  }

  /** Troca a senha e corta todo acesso aberto com a antiga: sessões e aplicativos (AD-148). */
  async complete(input: PasswordResetCompleteInput): Promise<void> {
    const { email } = await this.link(input.token)
    const passwordHash = await this.hasher.hash(input.password)
    await this.db.transaction(async (tx) => {
      // A conta é travada antes do link: dois links dela, usados juntos, travariam um ao outro.
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .for('update')
      const [reset] = await tx
        .delete(passwordResets)
        .where(this.validLink(input.token))
        .returning()
      if (!reset) throw linkInvalid()
      await tx
        .update(users)
        .set({ passwordHash, mustChangePassword: false, updatedAt: new Date() })
        .where(eq(users.id, reset.userId))
      await discardPasswordResets(tx, reset.userId)
      await this.sessions.revokeAllForUser(reset.userId, tx)
      await this.grants.revokeAllForUser(reset.userId, tx)
    })
    await this.throttle.reset(email)
  }

  async purge(): Promise<void> {
    await this.db
      .delete(passwordResets)
      .where(lte(passwordResets.expiresAt, this.clock.now()))
  }

  private validLink(token: string) {
    return and(
      eq(passwordResets.tokenHash, hashToken(token)),
      gt(passwordResets.expiresAt, this.clock.now()),
    )
  }
}

import { Inject, Injectable } from '@nestjs/common'
import {
  MESSAGES,
  type RegisterInput,
  type SessionUserDto,
} from '@ninbi/contracts'
import { and, eq, getTableColumns, sql } from 'drizzle-orm'
import { AppError } from '../common/app-error'
import { type AppDatabase, SYSTEM_DB } from '../database/database.module'
import { memberships, users } from '../database/schema'
import { OAuthGrantsService } from '../oauth/oauth-grants.service'
import { activeMembershipOf, oldestMembership } from './active-membership'
import { LoginThrottleService } from './login-throttle.service'
import { PasswordHasher } from './password-hasher'
import { SessionService } from './session.service'

@Injectable()
export class AuthService {
  private dummyHash?: Promise<string>

  constructor(
    @Inject(SYSTEM_DB) private readonly db: AppDatabase,
    @Inject(PasswordHasher) private readonly hasher: PasswordHasher,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(OAuthGrantsService) private readonly grants: OAuthGrantsService,
    @Inject(LoginThrottleService)
    private readonly throttle: LoginThrottleService,
  ) {}

  async register(input: RegisterInput): Promise<void> {
    const [admin] = await this.db
      .select({ organizationId: memberships.organizationId })
      .from(memberships)
      .where(
        and(eq(memberships.role, 'ADMIN'), eq(memberships.status, 'ACTIVE')),
      )
      .orderBy(...oldestMembership)
      .limit(1)
    if (!admin) {
      throw new AppError(
        409,
        'SETUP_REQUIRED',
        'Conclua o primeiro acesso para liberar o cadastro',
      )
    }

    await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({ name: input.name, email: input.email, passwordHash: '' })
        .onConflictDoNothing()
        .returning()
      if (!created) return
      await tx.insert(memberships).values({
        organizationId: admin.organizationId,
        userId: created.id,
        role: 'VIEWER',
        status: 'PENDING',
      })
    })
  }

  async login(
    email: string,
    password: string,
  ): Promise<{ user: SessionUserDto; token: string }> {
    if (await this.throttle.isLocked(email)) {
      throw new AppError(429, 'TOO_MANY_ATTEMPTS', MESSAGES.tooManyAttempts)
    }
    const [user] = await this.db
      .select({ ...getTableColumns(users), role: memberships.role })
      .from(users)
      .leftJoin(memberships, activeMembershipOf(users.id))
      .where(sql`lower(${users.email}) = ${email.toLowerCase()}`)
      .orderBy(...oldestMembership)
      .limit(1)

    // Sem credencial, verifica contra um hash fictício para o tempo não revelar o e-mail.
    const passwordOk = await this.hasher.verify(
      password,
      user?.passwordHash || (await this.getDummyHash()),
    )
    if (!user?.role || !passwordOk) {
      await this.throttle.registerFailure(email)
      throw new AppError(
        401,
        'INVALID_CREDENTIALS',
        MESSAGES.invalidCredentials,
      )
    }

    await this.throttle.reset(email)
    const { token } = await this.sessions.create(user.id)
    return {
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
      },
    }
  }

  /**
   * Troca a senha e corta todo acesso aberto com a antiga, menos a sessão de quem trocou: as
   * outras sessões e os aplicativos MCP (AD-148). Sem isso, quem invadiu a conta e segue logado
   * em outro navegador autorizaria o aplicativo de novo.
   */
  async changePassword(input: {
    userId: string
    sessionToken: string
    currentPassword: string
    newPassword: string
  }): Promise<void> {
    const { userId, currentPassword, newPassword } = input
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
    if (
      !user ||
      !(await this.hasher.verify(currentPassword, user.passwordHash))
    ) {
      throw new AppError(
        400,
        'CURRENT_PASSWORD_INCORRECT',
        MESSAGES.currentPasswordIncorrect,
      )
    }
    await this.db
      .update(users)
      .set({
        passwordHash: await this.hasher.hash(newPassword),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
    await this.sessions.revokeOthersForUser(userId, input.sessionToken)
    await this.grants.revokeAllForUser(userId)
  }

  async setInitialPassword(userId: string, newPassword: string): Promise<void> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
    if (!user?.mustChangePassword) {
      throw new AppError(
        409,
        'PASSWORD_NOT_TEMPORARY',
        MESSAGES.passwordNotTemporary,
      )
    }
    await this.db
      .update(users)
      .set({
        passwordHash: await this.hasher.hash(newPassword),
        mustChangePassword: false,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.hasher.hash('senha-ficticia-sem-usuario')
    return this.dummyHash
  }
}

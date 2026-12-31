import { randomBytes } from 'node:crypto'
import { Inject, Injectable } from '@nestjs/common'
import { MESSAGES, type SessionUserDto } from '@ninbi/contracts'
import { and, eq, sql } from 'drizzle-orm'
import { AppError } from '../common/app-error'
import { type AppDatabase, SYSTEM_DB } from '../database/database.module'
import { users } from '../database/schema'
import { OAuthGrantsService } from '../oauth/oauth-grants.service'
import { OrganizationsService } from '../organizations/organizations.service'
import { LoginThrottleService } from './login-throttle.service'
import { PasswordHasher } from './password-hasher'
import { discardPasswordResets } from './password-resets'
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
    @Inject(OrganizationsService)
    private readonly organizations: OrganizationsService,
  ) {}

  async login(
    email: string,
    password: string,
  ): Promise<{ user: SessionUserDto; token: string }> {
    if (await this.throttle.isLocked(email)) {
      throw new AppError(429, 'TOO_MANY_ATTEMPTS', MESSAGES.tooManyAttempts)
    }
    const [user] = await this.db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${email.toLowerCase()}`)

    // Sem credencial, verifica contra um hash fictício para o tempo não revelar o e-mail.
    const passwordOk = await this.hasher.verify(
      password,
      user?.passwordHash ?? (await this.getDummyHash()),
    )
    // Sem conta, nenhuma senha serve, nem a do hash fictício.
    const session =
      user && passwordOk
        ? await this.sessions.createForLogin(user.id, user.passwordHash)
        : null
    if (!user || !session) {
      await this.throttle.registerFailure(email)
      throw new AppError(
        401,
        'INVALID_CREDENTIALS',
        MESSAGES.invalidCredentials,
      )
    }

    await this.throttle.reset(email)
    return {
      token: session.token,
      user: await this.organizations.sessionOf(user),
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
    const incorrect = new AppError(
      400,
      'CURRENT_PASSWORD_INCORRECT',
      MESSAGES.currentPasswordIncorrect,
    )
    if (
      !user ||
      !(await this.hasher.verify(currentPassword, user.passwordHash))
    ) {
      throw incorrect
    }
    const passwordHash = await this.hasher.hash(newPassword)
    // Só grava sobre a senha conferida: outra troca pode ter terminado enquanto esta conferia.
    await this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(users)
        .set({ passwordHash, updatedAt: new Date() })
        .where(
          and(eq(users.id, userId), eq(users.passwordHash, user.passwordHash)),
        )
        .returning()
      if (!updated) throw incorrect
      await this.sessions.revokeOthersForUser(userId, input.sessionToken, tx)
      await this.grants.revokeAllForUser(userId, tx)
      await discardPasswordResets(tx, userId)
    })
  }

  /**
   * Troca a senha provisória pela da pessoa e encerra as outras sessões: o Admin que escolheu a
   * provisória pode ter entrado com ela.
   */
  async setInitialPassword(input: {
    userId: string
    sessionToken: string
    newPassword: string
  }): Promise<void> {
    const passwordHash = await this.hasher.hash(input.newPassword)
    // Conferir e gravar juntos: de dois envios simultâneos, só um define a senha.
    await this.db.transaction(async (tx) => {
      const [updated] = await tx
        .update(users)
        .set({ passwordHash, mustChangePassword: false, updatedAt: new Date() })
        .where(
          and(eq(users.id, input.userId), eq(users.mustChangePassword, true)),
        )
        .returning()
      if (!updated) {
        throw new AppError(
          409,
          'PASSWORD_NOT_TEMPORARY',
          MESSAGES.passwordNotTemporary,
        )
      }
      await this.sessions.revokeOthersForUser(
        input.userId,
        input.sessionToken,
        tx,
      )
      await this.grants.revokeAllForUser(input.userId, tx)
      await discardPasswordResets(tx, input.userId)
    })
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.hasher.hash(randomBytes(32).toString('hex'))
    return this.dummyHash
  }
}

import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common'
import { OrganizationLifecycleService } from '../organizations/organization-lifecycle.service'
import { BackgroundTasks } from './background-tasks'
import { PasswordResetService } from './password-reset.service'
import { SignupService } from './signup.service'

const HOUR_MS = 60 * 60 * 1000

/**
 * Apaga de hora em hora o que venceu: cadastros não confirmados, links de senha (CONTA-05) e
 * organizações com exclusão marcada (CONF-03).
 */
@Injectable()
export class ExpiredDataCleaner
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private timer?: NodeJS.Timeout

  constructor(
    @Inject(SignupService) private readonly signups: SignupService,
    @Inject(PasswordResetService) private readonly resets: PasswordResetService,
    @Inject(OrganizationLifecycleService)
    private readonly organizations: OrganizationLifecycleService,
    @Inject(BackgroundTasks) private readonly background: BackgroundTasks,
  ) {}

  onApplicationBootstrap(): void {
    const run = () => {
      this.background.run('purge links', () => this.cleanLinks())
      this.background.run('purge organizations', () =>
        this.organizations.purge(),
      )
    }
    run()
    this.timer = setInterval(run, HOUR_MS)
    this.timer.unref()
  }

  async cleanLinks(): Promise<void> {
    await this.signups.purge()
    await this.resets.purge()
  }

  onModuleDestroy(): void {
    clearInterval(this.timer)
  }
}

import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common'
import { BackgroundTasks } from './background-tasks'
import { PasswordResetService } from './password-reset.service'
import { SignupService } from './signup.service'

const HOUR_MS = 60 * 60 * 1000

/** Apaga de hora em hora os cadastros não confirmados e os links de senha vencidos (CONTA-05). */
@Injectable()
export class ExpiredLinksCleaner
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private timer?: NodeJS.Timeout

  constructor(
    @Inject(SignupService) private readonly signups: SignupService,
    @Inject(PasswordResetService) private readonly resets: PasswordResetService,
    @Inject(BackgroundTasks) private readonly background: BackgroundTasks,
  ) {}

  onApplicationBootstrap(): void {
    const run = () => this.background.run('purge links', () => this.clean())
    run()
    this.timer = setInterval(run, HOUR_MS)
    this.timer.unref()
  }

  async clean(): Promise<void> {
    await this.signups.purge()
    await this.resets.purge()
  }

  onModuleDestroy(): void {
    clearInterval(this.timer)
  }
}

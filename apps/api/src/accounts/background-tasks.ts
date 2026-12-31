import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common'
import { describeError } from '../common/describe-error'

/**
 * Trabalho que segue depois da resposta. Pedir um link responde antes de consultar a conta, para
 * nem o tempo dizer se o e-mail está cadastrado (CONTA-02, CONTA-07).
 */
@Injectable()
export class BackgroundTasks implements OnModuleDestroy {
  private readonly logger = new Logger('Background')
  private readonly running = new Set<Promise<void>>()

  run(name: string, task: () => Promise<void>): void {
    const promise = task()
      .catch((error: unknown) => {
        this.logger.error(`${name} failed error=${describeError(error)}`)
      })
      .finally(() => this.running.delete(promise))
    this.running.add(promise)
  }

  /** Espera o que já começou. */
  async settled(): Promise<void> {
    await Promise.all(this.running)
  }

  onModuleDestroy(): Promise<void> {
    return this.settled()
  }
}

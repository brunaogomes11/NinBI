import { MESSAGES } from '@ninbi/contracts'
import { AppError } from '../common/app-error'

export const QUERY_WAIT_MS = 30_000

interface Queue {
  running: number
  waiting: (() => void)[]
}

/**
 * Quantas consultas cada organização tem em andamento (SEG-03): uma só não ocupa o servidor
 * inteiro. A que não tem vaga espera, por ordem de chegada. Fica em memória, por processo.
 */
export class QuerySlots {
  private readonly queues = new Map<string, Queue>()

  constructor(
    private readonly maxPerOrganization: number,
    private readonly waitMs: number = QUERY_WAIT_MS,
  ) {}

  async run<T>(
    organizationId: string | null | undefined,
    work: () => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    const key = organizationId ?? '-'
    await this.enter(key, signal)
    try {
      return await work()
    } finally {
      this.leave(key)
    }
  }

  private async enter(key: string, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) throw canceled()
    const queue = this.queues.get(key) ?? { running: 0, waiting: [] }
    this.queues.set(key, queue)
    if (queue.running < this.maxPerOrganization) {
      queue.running++
      return
    }
    await new Promise<void>((resolve, reject) => {
      const stopWaiting = () => {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
      }
      const giveUp = (error: unknown) => {
        stopWaiting()
        queue.waiting.splice(queue.waiting.indexOf(start), 1)
        reject(error)
      }
      const onAbort = () => giveUp(canceled())
      // A vaga passa direto de quem sai: `running` não muda.
      const start = () => {
        stopWaiting()
        resolve()
      }
      const timer = setTimeout(() => giveUp(tooManyQueries()), this.waitMs)
      signal?.addEventListener('abort', onAbort, { once: true })
      queue.waiting.push(start)
    })
  }

  private leave(key: string): void {
    const queue = this.queues.get(key)
    if (!queue) return
    const next = queue.waiting.shift()
    if (next) next()
    else if (--queue.running === 0) this.queues.delete(key)
  }
}

/** Ninguém mais espera a resposta: o código é o mesmo da consulta cancelada já em andamento. */
function canceled(): AppError {
  return new AppError(422, 'QUERY_TIMEOUT', MESSAGES.queryCanceled)
}

function tooManyQueries(): AppError {
  return new AppError(429, 'TOO_MANY_QUERIES', MESSAGES.tooManyQueries)
}

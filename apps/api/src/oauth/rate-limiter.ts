/** Janela fixa em memória por chave (IP no registro, grant no /mcp). Por réplica da API. */
export class RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>()

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** Verdadeiro quando a chamada cabe na janela; conta a chamada. */
  take(key: string, now: number): boolean {
    const current = this.windows.get(key)
    if (!current || now - current.start >= this.windowMs) {
      if (this.windows.size > 10_000) this.prune(now)
      this.windows.set(key, { start: now, count: 1 })
      return true
    }
    current.count += 1
    return current.count <= this.limit
  }

  private prune(now: number): void {
    for (const [key, window] of this.windows) {
      if (now - window.start >= this.windowMs) this.windows.delete(key)
    }
  }
}

import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadOrganizationLimits } from '../../src/config/env'
import { QUERY_WAIT_MS, QuerySlots } from '../../src/limits/query-slots'
import { deferred } from '../support/deferred'

afterEach(() => vi.useRealTimers())

/** Consultas que só terminam quando o teste manda, e a ordem em que começaram. */
function setup(max: number) {
  vi.useFakeTimers()
  const slots = new QuerySlots(max)
  const started: string[] = []
  const query = (name: string, organization = 'a', signal?: AbortSignal) => {
    const end = deferred<string>()
    const result = slots.run(
      organization,
      () => {
        started.push(name)
        return end.promise
      },
      signal,
    )
    result.catch(() => {})
    return { result, finish: () => end.resolve(name), fail: end.reject }
  }
  return { started, query, settle: () => vi.advanceTimersByTimeAsync(0) }
}

describe('vagas de consulta por organização', () => {
  it('SEG-03 o padrão é 10 consultas e 30 s de espera', () => {
    expect(loadOrganizationLimits({}).queries).toBe(10)
    expect(QUERY_WAIT_MS).toBe(30_000)
  })

  it('SEG-03 a que não tem vaga espera e entra por ordem de chegada', async () => {
    const t = setup(1)
    const first = t.query('1')
    const second = t.query('2')
    t.query('3')
    await t.settle()
    expect(t.started).toEqual(['1'])
    first.finish()
    await t.settle()
    expect(t.started).toEqual(['1', '2'])
    second.fail(new Error('falhou'))
    await t.settle()
    expect(t.started).toEqual(['1', '2', '3'])
  })

  it('SEG-03 sem vaga em 30 s, recusa e não ocupa a próxima', async () => {
    const t = setup(1)
    const first = t.query('1')
    const late = t.query('2')
    await vi.advanceTimersByTimeAsync(QUERY_WAIT_MS)
    await expect(late.result).rejects.toMatchObject({
      status: 429,
      code: 'TOO_MANY_QUERIES',
      message: 'Muitas consultas ao mesmo tempo. Tente novamente.',
    })
    first.finish()
    await t.settle()
    t.query('3')
    await t.settle()
    expect(t.started).toEqual(['1', '3'])
  })

  it('SEG-03 uma organização cheia não atrasa a outra', async () => {
    const t = setup(1)
    t.query('a1')
    t.query('a2')
    t.query('b1', 'b')
    await t.settle()
    expect(t.started).toEqual(['a1', 'b1'])
  })

  it('SEG-03 cancelar durante a espera sai da fila', async () => {
    const t = setup(1)
    const first = t.query('1')
    const abort = new AbortController()
    const canceled = t.query('2', 'a', abort.signal)
    t.query('3')
    await t.settle()
    abort.abort()
    await expect(canceled.result).rejects.toThrow()
    first.finish()
    await t.settle()
    expect(t.started).toEqual(['1', '3'])
  })
})

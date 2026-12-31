import { type ArgumentsHost, Logger } from '@nestjs/common'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppErrorFilter } from '../../src/common/error.filter'
import { users } from '../../src/database/schema'
import { createTestDb } from '../db'

afterEach(() => vi.restoreAllMocks())

describe('erro 500 no log', () => {
  it('CONTA-08 a falha de uma consulta vai ao log sem os valores dela', async () => {
    const { db, client } = await createTestDb()
    const row = {
      name: 'Davi',
      email: 'davi@x.com',
      passwordHash: 'scrypt-secreto',
    }
    await db.insert(users).values(row)
    const failure = await db
      .insert(users)
      .values(row)
      .catch((error: unknown) => error)
    const logged = vi.spyOn(Logger.prototype, 'error').mockReturnValue()
    const json = vi.fn()
    const response = { status: () => ({ json }) }
    new AppErrorFilter().catch(failure, {
      switchToHttp: () => ({ getResponse: () => response }),
    } as unknown as ArgumentsHost)
    const text = JSON.stringify(logged.mock.calls)
    expect(text).toContain('code=23505')
    expect(text).toContain('insert into')
    expect(text).not.toMatch(/davi@x.com|scrypt-secreto/)
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'INTERNAL_ERROR' }),
    )
    await client.close()
  })
})

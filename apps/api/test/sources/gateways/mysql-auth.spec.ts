import { once } from 'node:events'
import type { AddressInfo, Server } from 'node:net'
import { createServer } from 'mysql2'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { MysqlGateway } from '../../../src/sources/gateways/mysql.gateway'
import { LOOPBACK_ALLOWED } from '../../support/address-policy'

const ACCESS_DENIED = "Access denied for user 'u'"
const opts = { timeoutMs: 2_000 }

describe('MySQL com senha errada', () => {
  let server: ReturnType<typeof createServer>
  let port: number

  // Servidor do protocolo real que recusa toda senha, para usar o driver de verdade.
  beforeEach(async () => {
    server = createServer((connection) => {
      connection.on('error', () => undefined)
      connection.serverHandshake({
        protocolVersion: 10,
        serverVersion: '8.0.0',
        connectionId: 1,
        statusFlags: 2,
        characterSet: 33,
        capabilityFlags: 0xffffff ^ 0x800,
        authCallback: (
          _params: unknown,
          done: (error: null, refusal: object) => void,
        ) => done(null, { message: ACCESS_DENIED, code: 1045 }),
      })
    })
    // O servidor do `mysql2` não repassa o `listening` do servidor de rede dele.
    const { _server: network } = server as unknown as { _server: Server }
    server.listen(0)
    await once(network, 'listening')
    port = (network.address() as AddressInfo).port
  })
  afterEach(() => server.close(() => undefined))

  const cfg = () => ({
    host: '127.0.0.1',
    port,
    database: 'b',
    username: 'u',
    password: 'errada',
    ssl: false,
  })

  it.each([
    ['testar', (g: MysqlGateway) => g.verify(cfg(), opts)],
    [
      'consultar',
      (g: MysqlGateway) =>
        g.read(cfg(), 'SELECT 1', [], { ...opts, maxRows: 1 }),
    ],
  ])(
    'CONN-08 %s devolve a recusa do banco, sem ficar esperando',
    async (_name, run) => {
      await expect(run(new MysqlGateway(LOOPBACK_ALLOWED))).rejects.toThrow(
        ACCESS_DENIED,
      )
    },
    6_000,
  )
})

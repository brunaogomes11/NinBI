import { createServer as createHttpServer } from 'node:http'
import { type AddressInfo, createServer, type Server } from 'node:net'
import { HumanMessage } from '@langchain/core/messages'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  LangChainChatModelFactory,
  type LlmSnapshot,
} from '../../src/llm/chat-model.factory'
import { LlmClient } from '../../src/llm/llm-client'
import { McpClientService } from '../../src/mcp/mcp-client.service'
import { DriverNeo4jGateway } from '../../src/neo4j/driver-neo4j.gateway'
import { AddressPolicy } from '../../src/network/address-policy'
import { createGuardedFetch } from '../../src/network/guarded-fetch'
import { MssqlGateway } from '../../src/sources/gateways/mssql.gateway'
import { MysqlGateway } from '../../src/sources/gateways/mysql.gateway'
import { PgGateway } from '../../src/sources/gateways/pg.gateway'
import { SourceTimeoutError } from '../../src/sources/source'
import { resolverOf } from '../support/address-policy'
import { startBoltRouter } from './bolt-server'

const NOT_ALLOWED = 'Este endereço não é permitido'
const names = { interno: ['127.0.0.1'] }
/** A mensagem que a tela mostra quando a operação falha. */
async function failureOf(work: Promise<unknown>): Promise<string> {
  try {
    await work
    return 'não falhou'
  } catch (error) {
    const { providerMessage, message } = error as {
      providerMessage?: string
      message: string
    }
    return providerMessage ?? message
  }
}

const opts = { timeoutMs: 3_000 }

let server: Server
let port: number
let accepted: number

// Conta quem chega e desliga na hora: basta saber se o driver bateu na porta.
beforeEach(async () => {
  accepted = 0
  server = createServer((socket) => {
    accepted++
    socket.on('error', () => undefined)
    socket.destroy()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  port = (server.address() as AddressInfo).port
})
afterEach(() => new Promise((resolve) => server.close(resolve)))

const sqlConfig = (host: string) => ({
  host,
  port,
  database: 'b',
  username: 'u',
  password: 'p',
  ssl: false,
})
const llm = (provider: LlmSnapshot['provider']) => {
  return (policy: AddressPolicy, host: string) =>
    new LlmClient(new LangChainChatModelFactory(policy), 3_000).call(
      {
        provider,
        model: 'm',
        baseUrl: `http://${host}:${port}`,
        apiKey: null,
      },
      [new HumanMessage('oi')],
      { userId: 'u', purpose: 'test', attempt: null },
    )
}

const clients: [
  string,
  (policy: AddressPolicy, host: string) => Promise<unknown>,
][] = [
  ['PostgreSQL', (p, h) => new PgGateway(p).verify(sqlConfig(h), opts)],
  ['MySQL', (p, h) => new MysqlGateway(p).verify(sqlConfig(h), opts)],
  ['SQL Server', (p, h) => new MssqlGateway(p).verify(sqlConfig(h), opts)],
  ...['bolt', 'neo4j'].map((scheme): (typeof clients)[number] => [
    `Neo4j por ${scheme}`,
    (p, h) =>
      new DriverNeo4jGateway(p).verify(
        {
          uri: `${scheme}://${h}:${port}`,
          username: 'u',
          password: 'p',
          database: null,
        },
        opts,
      ),
  ]),
  [
    'servidor MCP',
    (p, h) => new McpClientService(3_000, p).listTools(`http://${h}:${port}/`),
  ],
  ['Ollama', llm('OLLAMA')],
  ['LLM compatível com OpenAI', llm('OPENAI_COMPATIBLE')],
]

describe.each(clients)('saída para a rede: %s', (_name, connect) => {
  it.each(['127.0.0.1', 'interno'])(
    'SEG-01 recusa %s sem abrir conexão',
    async (host) => {
      const policy = new AddressPolicy([], resolverOf(names))
      const error = await failureOf(connect(policy, host))
      expect(error).toBe(NOT_ALLOWED)
      expect(accepted).toBe(0)
    },
  )

  it('SEG-01 o host liberado é alcançado', async () => {
    const policy = new AddressPolicy(['interno'], resolverOf(names))
    const error = await failureOf(connect(policy, 'interno'))
    expect(accepted).toBeGreaterThan(0)
    expect(error).not.toBe(NOT_ALLOWED)
  })

  it('SEG-02 conecta no endereço conferido: o nome que muda depois não vale', async () => {
    let calls = 0
    // Só a primeira resposta é a permitida; a segunda levaria a outro lugar.
    const policy = new AddressPolicy(
      ['127.0.0.1'],
      (_host, _options, callback) =>
        callback(null, [
          { address: calls++ === 0 ? '127.0.0.1' : '10.255.0.1', family: 4 },
        ]),
    )
    await connect(policy, 'muda').catch(() => undefined)
    expect(accepted).toBeGreaterThan(0)
  })
})

describe('destinos indicados pelo servidor', () => {
  it('SEG-02 Neo4j: endereço interno na tabela de rotas é recusado sem conexão', async () => {
    const router = await startBoltRouter(`interno:${port}`)
    try {
      const policy = new AddressPolicy(
        [],
        resolverOf({ ...names, publico: ['127.0.0.1'] }),
      )
      // Só o roteador é liberado: faz as vezes do servidor público do atacante.
      const attacker = new AddressPolicy(
        ['publico'],
        resolverOf({ ...names, publico: ['127.0.0.1'] }),
      )
      const verify = (p: AddressPolicy) =>
        new DriverNeo4jGateway(p).verify(
          {
            uri: `neo4j://publico:${router.port}`,
            username: 'u',
            password: 'p',
            database: 'neo4j',
          },
          opts,
        )
      await expect(verify(policy)).rejects.toThrow(NOT_ALLOWED)
      expect(router.routed()).toBe(0)
      await expect(verify(attacker)).rejects.toThrow(NOT_ALLOWED)
      expect(router.routed()).toBeGreaterThan(0)
      expect(accepted).toBe(0)
    } finally {
      await router.close()
    }
  })

  it('SEG-02 HTTP: redirecionamento para endereço interno é recusado', async () => {
    const http = createHttpServer((req, res) => {
      const target = req.url === '/nome' ? 'interno' : '127.0.0.2'
      res.writeHead(302, { location: `http://${target}:${port}/` }).end()
    })
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve))
    const policy = new AddressPolicy(
      ['publico'],
      resolverOf({ ...names, publico: ['127.0.0.1'] }),
    )
    const base = `http://publico:${(http.address() as AddressInfo).port}`
    try {
      for (const path of ['/nome', '/ip']) {
        await expect(
          createGuardedFetch(policy)(base + path),
          path,
        ).rejects.toThrow(NOT_ALLOWED)
      }
      expect(accepted).toBe(0)
    } finally {
      http.closeAllConnections()
      http.close()
    }
  })

  it.each([
    [
      'PostgreSQL',
      (p: AddressPolicy, tls: number) =>
        new PgGateway(p).verify(
          { ...sqlConfig('interno'), port: tls, ssl: true },
          opts,
        ),
    ],
    [
      'Neo4j',
      (p: AddressPolicy, tls: number) =>
        new DriverNeo4jGateway(p).verify(
          {
            uri: `bolt+s://interno:${tls}`,
            username: 'u',
            password: 'p',
            database: null,
          },
          opts,
        ),
    ],
    [
      'HTTPS',
      (p: AddressPolicy, tls: number) =>
        createGuardedFetch(p)(`https://interno:${tls}/`),
    ],
  ])(
    'SEG-02 %s: o certificado é pedido pelo nome original, não pelo IP',
    async (_name, connect) => {
      const TLS_HANDSHAKE = 0x16
      let hello = ''
      const tls = createServer((socket) => {
        socket.on('error', () => undefined)
        socket.on('data', (data) => {
          if (data[0] === TLS_HANDSHAKE) {
            hello = data.toString('latin1')
            socket.destroy()
          } else socket.write('S') // o PostgreSQL aceita passar para TLS
        })
      })
      await new Promise<void>((resolve) => tls.listen(0, '127.0.0.1', resolve))
      const policy = new AddressPolicy(['interno'], resolverOf(names))
      await connect(policy, (tls.address() as AddressInfo).port).catch(
        () => undefined,
      )
      await new Promise((resolve) => tls.close(resolve))
      expect(hello).toContain('interno')
    },
  )

  it('SEG-01 PostgreSQL: caminho de socket local é recusado', async () => {
    const gateway = new PgGateway(new AddressPolicy())
    await expect(
      gateway.verify(sqlConfig('/var/run/postgresql'), opts),
    ).rejects.toThrow(NOT_ALLOWED)
  })

  it('SEG-02 SQL Server: DNS lento da instância nomeada respeita prazo e cancelamento', async () => {
    const slow = new AddressPolicy([], (_host, _options, callback) => {
      setTimeout(
        () => callback(null, [{ address: '8.8.8.8', family: 4 }]),
        1_500,
      )
    })
    const gateway = new MssqlGateway(slow)
    const config = sqlConfig('lento\\SQLEXPRESS')
    const started = Date.now()
    await expect(
      gateway.verify(config, { timeoutMs: 200 }),
    ).rejects.toBeInstanceOf(SourceTimeoutError)
    await expect(
      gateway.read(config, 'SELECT 1', [], {
        timeoutMs: 5_000,
        maxRows: 1,
        signal: AbortSignal.timeout(200),
      }),
    ).rejects.toBeInstanceOf(SourceTimeoutError)
    expect(Date.now() - started).toBeLessThan(1_200)
  })

  it('SEG-01 SQL Server: a instância nomeada também é conferida', async () => {
    const gateway = new MssqlGateway(new AddressPolicy([], resolverOf(names)))
    await expect(
      gateway.verify(sqlConfig('interno\\SQLEXPRESS'), opts),
    ).rejects.toThrow(NOT_ALLOWED)
  })
})

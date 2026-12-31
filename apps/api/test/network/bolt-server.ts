import { createServer } from 'node:net'

type Value = string | number | Value[] | { [key: string]: Value }

/** PackStream, só o que as respostas abaixo usam. */
function pack(value: Value): Buffer {
  if (typeof value === 'number') {
    return Buffer.from([0xc9, value >> 8, value & 255])
  }
  if (typeof value === 'string') {
    const text = Buffer.from(value)
    return Buffer.concat([Buffer.from([0xd0, text.length]), text])
  }
  if (Array.isArray(value)) {
    return Buffer.concat([
      Buffer.from([0x90 + value.length]),
      ...value.map(pack),
    ])
  }
  const entries = Object.entries(value)
  return Buffer.concat([
    Buffer.from([0xa0 + entries.length]),
    ...entries.flatMap(([key, item]) => [pack(key), pack(item)]),
  ])
}

function success(metadata: Value): Buffer {
  const body = Buffer.concat([Buffer.from([0xb1, 0x70]), pack(metadata)])
  const size = Buffer.from([body.length >> 8, body.length & 255])
  return Buffer.concat([size, body, Buffer.from([0, 0])])
}

const HELLO = 0x01
const ROUTE = 0x66

/** Servidor Bolt 4.4 mínimo cuja tabela de rotas aponta sempre para `advertised`. */
export async function startBoltRouter(advertised: string) {
  let routed = 0
  const server = createServer((socket) => {
    let shaken = false
    socket.on('error', () => undefined)
    socket.on('data', (data) => {
      if (!shaken) {
        shaken = true
        socket.write(Buffer.from([0, 0, 4, 4]))
        return
      }
      const tag = data[3]
      if (tag === HELLO) {
        socket.write(success({ server: 'Neo4j/4.4.0', connection_id: 'c1' }))
      } else if (tag === ROUTE) {
        routed++
        const servers = ['ROUTE', 'READ', 'WRITE'].map((role) => ({
          addresses: [advertised],
          role,
        }))
        socket.write(success({ rt: { ttl: 300, db: 'neo4j', servers } }))
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    port: (server.address() as { port: number }).port,
    routed: () => routed,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

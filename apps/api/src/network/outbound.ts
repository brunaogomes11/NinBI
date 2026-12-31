import { once } from 'node:events'
import { Socket } from 'node:net'
import { SourceGatewayError } from '../sources/source'
import {
  AddressNotAllowedError,
  type AddressPolicy,
  refusalOf,
} from './address-policy'

/** Socket que só conecta em endereço permitido; os drivers o usam no lugar do deles. */
class GuardedSocket extends Socket {
  constructor(private readonly outbound: Outbound) {
    super()
  }

  // Os drivers chamam `connect(porta, host)`. Um caminho de socket local
  // (`/var/run/...`, que o `pg` aceita como host) chega sem host e é recusado.
  override connect(...args: unknown[]): this {
    const [port, host] = args
    try {
      if (typeof host !== 'string') throw new AddressNotAllowedError()
      this.outbound.policy.assertLiteral(host)
    } catch (error) {
      this.outbound.note(error)
      process.nextTick(() => this.destroy(error as Error))
      return this
    }
    return super.connect({
      port: Number(port),
      host,
      lookup: (name, options, callback) =>
        this.outbound.policy.lookup(name, options, (error, ...rest) => {
          this.outbound.note(error)
          callback(error, ...rest)
        }),
    })
  }
}

/**
 * As conexões que uma operação abre em um banco. Guarda a recusa, porque os
 * drivers a embrulham ou a trocam por uma mensagem própria.
 */
export class Outbound {
  private refused = false

  constructor(readonly policy: AddressPolicy) {}

  note(error: unknown): void {
    if (refusalOf(error)) this.refused = true
  }

  socket(): Socket {
    return new GuardedSocket(this)
  }

  /** Socket já conectado, para o driver que espera por ele pronto. */
  async connect(
    host: string,
    port: number,
    signal?: AbortSignal,
  ): Promise<Socket> {
    const socket = this.socket()
    socket.connect(port, host)
    try {
      await once(socket, 'connect', { signal })
      return socket
    } catch (error) {
      // Sem ouvinte, um erro tardio do socket encerraria o processo.
      socket.on('error', () => undefined)
      socket.destroy()
      throw error
    }
  }

  async resolve(host: string): Promise<string> {
    try {
      return await this.policy.resolve(host)
    } catch (error) {
      this.note(error)
      throw error
    }
  }

  /** O erro que a operação mostra: a recusa, quando foi ela que impediu a conexão. */
  toError<E extends Error>(
    error: unknown,
    convert: (error: unknown) => E,
  ): E | SourceGatewayError {
    if (!this.refused) return convert(error)
    return new SourceGatewayError(
      new AddressNotAllowedError().message,
      'ADDRESS_NOT_ALLOWED',
    )
  }
}

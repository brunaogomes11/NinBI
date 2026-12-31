import type { Pool, PoolClient, QueryResult } from 'pg'
import { currentOrganizationId, tenantPrelude } from './tenant-context'

type QueryArgs = Parameters<PoolClient['query']>

/**
 * Pool do NinBI preso à organização da operação em curso. O drizzle o usa como um `Pool`
 * comum: cada consulta avulsa e cada transação roda com o papel restrito e a organização
 * definidos por `SET LOCAL`, que somem no fim da transação e não vazam para o próximo uso da
 * conexão. Nenhum serviço precisa lembrar de filtrar.
 *
 * O nome precisa conter "Pool": é por ele que o drizzle decide pedir uma conexão própria
 * para a transação.
 */
export class TenantPool {
  constructor(private readonly pool: Pool) {}

  /**
   * O pool só ouve o `error` de conexões ociosas. Sem este ouvinte, uma queda do PostgreSQL com
   * a conexão em uso encerraria o processo; com ele, só a consulta em andamento é rejeitada.
   */
  private async checkout(): Promise<PoolClient> {
    const client = await this.pool.connect()
    const release = client.release.bind(client)
    client.on('error', ignoreConnectionError)
    client.release = (error) => {
      client.off('error', ignoreConnectionError)
      release(error)
    }
    return client
  }

  async query(...args: QueryArgs): Promise<QueryResult> {
    const client = await this.checkout()
    let broken: Error | undefined
    try {
      await client.query(`BEGIN; ${tenantPrelude(currentOrganizationId())}`)
      const result = await run(client, args)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK').catch((failure: Error) => {
        broken = failure
      })
      throw error
    } finally {
      client.release(broken)
    }
  }

  /** Conexão para uma transação do drizzle, cujo primeiro comando é sempre o `begin`. */
  async connect(): Promise<Pick<PoolClient, 'release'> & TenantPoolClient> {
    const client = await this.checkout()
    let started = false
    return {
      query: async (...args) => {
        if (started) return run(client, args)
        started = true
        try {
          const result = await run(client, args)
          await client.query(tenantPrelude(currentOrganizationId()))
          return result
        } catch (error) {
          // O drizzle só devolve a conexão depois que o `begin` passa.
          client.release(error as Error)
          throw error
        }
      },
      release: (error) => client.release(error),
    }
  }
}

interface TenantPoolClient {
  query(...args: QueryArgs): Promise<QueryResult>
}

/** A mesma falha já chega a quem consulta, como rejeição. */
function ignoreConnectionError(): void {}

function run(client: PoolClient, args: QueryArgs): Promise<QueryResult> {
  return client.query(...args) as unknown as Promise<QueryResult>
}

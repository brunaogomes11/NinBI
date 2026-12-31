import type { McpServer } from '@modelcontextprotocol/server'
import {
  type ConnectionCreate,
  type ConnectionDto,
  connectionCreateSchema,
  connectionLanguage,
  isRelationalSchema,
  type SchemaDto,
} from '@ninbi/contracts'
import { z } from 'zod'
import { ZodValidationPipe } from '../../common/zod.pipe'
import type { ConnectionsService } from '../../connections/connections.service'
import type { SchemaQueryService } from '../../schema/schema-query.service'
import { runTool, type ToolLogContext } from '../tool-result'

export interface ConnectionToolDeps {
  organizationId: string
  connections: ConnectionsService
  schemas: SchemaQueryService
}

const PASSWORD_WARNING =
  'Atenção: a senha informada aqui passa pelo seu cliente MCP e pela IA dele antes de chegar ao NinBI. O NinBI a guarda cifrada e nunca a devolve. Se preferir que a senha não passe pela IA, cadastre a conexão na tela Configurações > Conexões do NinBI.'

const connectionInput = z.object({
  type: z
    .enum(['NEO4J', 'POSTGRES', 'MYSQL', 'SQLSERVER'])
    .describe('Tipo do banco'),
  name: z
    .string()
    .describe('Nome da conexão no NinBI, até 80 caracteres, único'),
  uri: z
    .string()
    .optional()
    .describe('Só NEO4J: neo4j://host:7687, neo4j+s://..., bolt://...'),
  host: z
    .string()
    .optional()
    .describe('Só SQL: nome ou IP do servidor, sem esquema'),
  port: z
    .number()
    .int()
    .optional()
    .describe('Só SQL: porta (5432, 3306, 1433...)'),
  database: z
    .string()
    .nullable()
    .optional()
    .describe('Banco: obrigatório nos SQL; opcional no Neo4j'),
  ssl: z
    .boolean()
    .optional()
    .describe('Só SQL: criptografa e valida o certificado'),
  username: z.string().describe('Usuário do banco (de preferência só leitura)'),
  password: z
    .string()
    .optional()
    .describe('Senha do banco. Obrigatória no Neo4j; nos SQL pode ser vazia'),
})

const connectionOutput = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  language: z.enum(['CYPHER', 'SQL']),
  schemaStatus: z.string(),
})

function summary(connection: ConnectionDto) {
  return {
    id: connection.id,
    name: connection.name,
    type: connection.type,
    language: connectionLanguage(connection.type),
    schemaStatus: connection.schemaStatus,
  }
}

/** Valida como o `POST /api/connections`; SQL recebe `ssl: false` quando a IA não informa. */
function parseConnection(
  input: z.infer<typeof connectionInput>,
): ConnectionCreate {
  const value =
    input.type === 'NEO4J'
      ? {
          type: input.type,
          name: input.name,
          uri: input.uri,
          database: input.database ?? null,
          username: input.username,
          password: input.password ?? '',
        }
      : {
          type: input.type,
          name: input.name,
          host: input.host,
          port: input.port,
          database: input.database,
          ssl: input.ssl ?? false,
          username: input.username,
          password: input.password ?? '',
        }
  return new ZodValidationPipe(connectionCreateSchema).transform(
    value,
  ) as ConnectionCreate
}

/** Tira o exemplo de toda coluna ou propriedade marcada para não ir à IA (SCH-22, SCS-16). */
function withoutHiddenExamples(schema: SchemaDto): SchemaDto {
  if (isRelationalSchema(schema)) {
    return {
      ...schema,
      tables: schema.tables.map((table) => ({
        ...table,
        columns: table.columns.map((column) => ({
          ...column,
          example: column.sendExample ? column.example : null,
        })),
      })),
    }
  }
  const strip = <
    T extends {
      properties: { sendExample: boolean; example: string | null }[]
    },
  >(
    element: T,
  ): T => ({
    ...element,
    properties: element.properties.map((property) => ({
      ...property,
      example: property.sendExample ? property.example : null,
    })),
  })
  return {
    ...schema,
    labels: schema.labels.map(strip),
    relationshipTypes: schema.relationshipTypes.map(strip),
  }
}

export function registerConnectionReadTools(
  server: McpServer,
  deps: ConnectionToolDeps,
  log: ToolLogContext,
): void {
  server.registerTool(
    'list_connections',
    {
      title: 'Listar conexões de banco',
      description:
        'Lista as conexões de banco cadastradas no NinBI (Neo4j, PostgreSQL, MySQL, SQL Server), com a linguagem de consulta (CYPHER ou SQL) e o estado da leitura do schema. Use o id ao criar um dashboard e ao ler o schema.',
      inputSchema: z.object({}),
      outputSchema: z.object({ connections: z.array(connectionOutput) }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () =>
      runTool('list_connections', log, async () => ({
        connections: (await deps.connections.list()).map(summary),
      })),
  )

  server.registerTool(
    'get_connection_schema',
    {
      title: 'Ler o schema de uma conexão',
      description:
        'Devolve o schema lido do banco: no Neo4j, labels, tipos de relacionamento e propriedades; nos SQL, tabelas, colunas e chaves estrangeiras, com exemplos de valores quando permitidos. Leia antes de escrever consultas. Com status READING ou NEVER e sem schema, tente de novo em alguns segundos.',
      inputSchema: z.object({
        connectionId: z.string().describe('id de list_connections'),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ connectionId }) =>
      runTool('get_connection_schema', log, async () => {
        const schema = await deps.schemas.get(connectionId)
        const empty = isRelationalSchema(schema)
          ? schema.tables.length === 0
          : schema.labels.length === 0 && schema.relationshipTypes.length === 0
        if (empty && schema.status !== 'READY') {
          return {
            status: schema.status,
            error: schema.error,
            retryAfterSec: 5,
          }
        }
        return { status: schema.status, schema: withoutHiddenExamples(schema) }
      }),
  )
}

export function registerConnectionManageTools(
  server: McpServer,
  deps: ConnectionToolDeps,
  log: ToolLogContext,
): void {
  server.registerTool(
    'test_connection',
    {
      title: 'Testar uma conexão nova',
      description: `Testa se o NinBI alcança o banco com os dados informados, sem gravar nada. ${PASSWORD_WARNING}`,
      inputSchema: connectionInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    (input) =>
      runTool('test_connection', log, async () => {
        await deps.connections.testNew(parseConnection(input))
        return { ok: true }
      }),
  )

  server.registerTool(
    'create_connection',
    {
      title: 'Cadastrar uma conexão de banco',
      description: `${PASSWORD_WARNING} Testa a conexão, grava-a se o teste passar e começa a ler o schema (acompanhe com get_connection_schema). Prefira um usuário de banco só leitura.`,
      inputSchema: connectionInput,
      outputSchema: z.object({ connection: connectionOutput }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: true,
      },
    },
    (input) =>
      runTool('create_connection', log, async () => ({
        connection: summary(
          await deps.connections.create(
            deps.organizationId,
            parseConnection(input),
          ),
        ),
      })),
  )
}

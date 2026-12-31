import type { INestApplication, Type } from '@nestjs/common'
import { AbstractLoader, ExpressLoader } from '@nestjs/serve-static'
import { Test } from '@nestjs/testing'
import request from 'supertest'
import {
  ACCOUNT_CONFIG,
  type AccountConfig,
} from '../src/accounts/account-config'
import { BackgroundTasks } from '../src/accounts/background-tasks'
import { configureApp } from '../src/app.factory'
import { AppModule } from '../src/app.module'
import { Clock } from '../src/common/clock'
import { DASHBOARD_SHARE_RESOLVER } from '../src/dashboard-access/dashboard-share-resolver'
import {
  type AppDatabase,
  DB,
  SYSTEM_DB,
} from '../src/database/database.module'
import { CHAT_MODEL_FACTORY } from '../src/llm/chat-model.factory'
import { Mailer } from '../src/mail/mailer'
import { NEO4J_GATEWAY } from '../src/neo4j/neo4j.gateway'
import { AddressPolicy } from '../src/network/address-policy'
import {
  MYSQL_GATEWAY,
  POSTGRES_GATEWAY,
  SQLSERVER_GATEWAY,
} from '../src/sources/gateways/sql.gateway'
import { createTestDb } from './db'
import { FakeChatModelFactory } from './fakes/fake-chat-model.factory'
import { FakeMailer } from './fakes/fake-mailer'
import { FakeNeo4jGateway } from './fakes/fake-neo4j.gateway'
import { FakeShareResolver } from './fakes/fake-share-resolver'
import { FakeSqlGateway } from './fakes/fake-sql.gateway'
import { LOOPBACK_ALLOWED } from './support/address-policy'
import { useTestOrganization } from './support/default-organization'

/** Relógio controlável: começa em 2026-01-01T12:00:00Z e só anda quando o teste manda. */
export class FakeClock extends Clock {
  private current = new Date('2026-01-01T12:00:00.000Z')

  now(): Date {
    return new Date(this.current)
  }

  advance(milliseconds: number): void {
    this.current = new Date(this.current.getTime() + milliseconds)
  }
}

export interface TestAppOptions {
  /** Substitui o banco, por exemplo para simular o PostgreSQL fora do ar. */
  db?: AppDatabase
  /** Compartilhamentos de teste; sem a opção, ninguém compartilha nada. */
  shares?: FakeShareResolver
  /** Usa o `DbShareResolver` real em vez do fake (testes de `compartilhamento`). */
  realShares?: boolean
  /** Controllers só de teste (rotas de sonda) somados ao AppModule. */
  controllers?: Type[]
  /** Modelos de chat de teste; sem a opção, o app usa um `FakeChatModelFactory` vazio. */
  chatModels?: FakeChatModelFactory
  /** Troca providers do app, por exemplo os prazos injetáveis, por valores curtos de teste. */
  overrides?: { provide: unknown; useValue: unknown }[]
  /** Endereço dos links e quem pode criar conta; por padrão, qualquer pessoa. */
  accounts?: Partial<AccountConfig>
  /** `false` deixa sem organização a requisição que não manda o cabeçalho, como no app real. */
  defaultOrganization?: false
}

export const TEST_ACCOUNTS: AccountConfig = {
  publicUrl: 'https://bi.teste',
  signupEnabled: true,
  platformAdmins: [],
}

export async function createTestApp(options: TestAppOptions = {}) {
  const { db, tenantDb, client } = await createTestDb()
  const clock = new FakeClock()
  const neo4j = new FakeNeo4jGateway()
  const mailer = new FakeMailer()
  // Um gateway SQL falso por tipo de banco (fontes-sql).
  const sql = {
    POSTGRES: new FakeSqlGateway(),
    MYSQL: new FakeSqlGateway(),
    SQLSERVER: new FakeSqlGateway(),
  }
  const chatModels = options.chatModels ?? new FakeChatModelFactory()
  const shares = options.shares ?? new FakeShareResolver()
  let builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: options.controllers,
  })
    .overrideProvider(DB)
    .useValue(options.db ?? tenantDb)
    .overrideProvider(SYSTEM_DB)
    .useValue(options.db ?? db)
    .overrideProvider(Clock)
    .useValue(clock)
    .overrideProvider(AddressPolicy)
    .useValue(LOOPBACK_ALLOWED)
    .overrideProvider(Mailer)
    .useValue(mailer)
    .overrideProvider(ACCOUNT_CONFIG)
    .useValue({ ...TEST_ACCOUNTS, ...options.accounts })
    .overrideProvider(NEO4J_GATEWAY)
    .useValue(neo4j)
    .overrideProvider(POSTGRES_GATEWAY)
    .useValue(sql.POSTGRES)
    .overrideProvider(MYSQL_GATEWAY)
    .useValue(sql.MYSQL)
    .overrideProvider(SQLSERVER_GATEWAY)
    .useValue(sql.SQLSERVER)
    .overrideProvider(CHAT_MODEL_FACTORY)
    .useValue(chatModels)
    // No módulo de teste o adaptador HTTP só existe depois do compile: sem isto o serve-static cai no loader nulo.
    .overrideProvider(AbstractLoader)
    .useClass(ExpressLoader)
  // SPEC_DEVIATION: o design diz "sem `shares`, o app usa o resolver real"; os testes de
  // dashboards-consultas dependem do fake como padrão, então o resolver real vem por `realShares`.
  if (!options.realShares) {
    builder = builder
      .overrideProvider(DASHBOARD_SHARE_RESOLVER)
      .useValue(shares)
  }
  for (const { provide, useValue } of options.overrides ?? []) {
    builder = builder.overrideProvider(provide).useValue(useValue)
  }
  const moduleRef = await builder.compile()
  const app: INestApplication = moduleRef.createNestApplication()
  if (options.defaultOrganization !== false) useTestOrganization(app)
  configureApp(app)
  await app.init()
  return {
    app,
    db,
    clock,
    neo4j,
    mailer,
    /** Espera o trabalho que segue depois da resposta, como o envio dos links. */
    settled: () => app.get(BackgroundTasks).settled(),
    sql,
    chatModels,
    shares,
    http: request.agent(app.getHttpServer()),
    close: async () => {
      await app.close()
      await client.close()
    },
  }
}

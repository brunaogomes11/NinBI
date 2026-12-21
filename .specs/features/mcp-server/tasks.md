# MCP Server Tasks

**Design**: [MCP Server Design](design.md)
**Status**: In progress
**Approved**: 2026-12-21 - user: "Aprovar e implementar"
**Build**: `pnpm build; pnpm typecheck; pnpm lint`
**Run api**: `pnpm --filter @ninbi/api test test/oauth/ test/mcp-server/`
**Run web**: `pnpm --filter @ninbi/web test src/features/oauth`

## Test Coverage Matrix

| Code Layer | Required Test Type | Coverage Expectation | Location Pattern | Run Command |
| --- | --- | --- | --- | --- |
| PKCE, códigos, tokens, rotação e reuso | unit + integration | S256 certo e errado, código vencido e reusado, redirect divergente, resource divergente, refresh girado e reusado, revogação | `apps/api/test/oauth/` | Run api |
| Registro e CIMD | integration | Registro válido e inválido, redirect `http` não local recusado, CIMD válido, `client_id` divergente, IP privado, corpo grande, prazo | `apps/api/test/oauth/` | Run api |
| Metadados e 401 | integration (supertest no app inteiro) | `.well-known` fora do prefixo e do SPA, `WWW-Authenticate`, MCP desligado sem `NINBI_PUBLIC_URL` | `apps/api/test/mcp-server/` | Run api |
| Ferramentas | integration com cliente MCP real (`@modelcontextprotocol/client` + PGlite + fontes de teste) | Cada ferramenta por papel; segredo ausente das respostas; conflito de versão; operação inválida não grava; probe sem linhas | `apps/api/test/mcp-server/` | Run api |
| `applyOperations` | unit | Cada operação, refs, tudo ou nada, widgets de fonte MCP | `apps/api/test/mcp-server/dashboard-operations.spec.ts` | Run api |
| Consentimento e aplicativos | component | Login e volta, permitir, recusar, erro de cliente sem redirect, listar e revogar, Admin vê todos | `apps/web/src/features/oauth/*.test.tsx` | Run web |
| Fluxo completo | e2e manual | Claude Code / Claude Desktop real contra o compose | `proofs.md` | — |

## Gate Check Commands

| Gate Level | When to Use | Command |
| --- | --- | --- |
| quick | OAuth puro e `applyOperations` | `pnpm --filter @ninbi/api test test/oauth/ test/mcp-server/dashboard-operations.spec.ts` |
| full | Qualquer task de API | `pnpm --filter @ninbi/api test` |
| web | Tasks de web | `pnpm --filter @ninbi/web test` |
| build | Antes da primeira task e no fechamento | Comandos de Build e `pnpm test` |

## Execution Plan

### Phase 1: Servidor de autorização

```mermaid
flowchart TD
  T1 --> T2
  T1 --> T3
  T2 --> T4
  T3 --> T4
  T4 --> T5
  T4 --> T6
```

### Phase 2: Endpoint e ferramentas

```mermaid
flowchart TD
  T5 --> T7
  T7 --> T8
  T7 --> T9
  T9 --> T10
  T10 --> T11
```

### Phase 3: Web e fechamento

```mermaid
flowchart TD
  T4 --> T12
  T6 --> T13
  T11 --> T14
  T12 --> T14
  T13 --> T14
```

## Task Breakdown

### T1: Config, migração e módulo OAuth

**What**: `NINBI_PUBLIC_URL` (validada: http(s), sem barra final, sem caminho) e `mcpEnabled`; migração `0011_oauth_mcp.sql` com `oauth_clients`, `oauth_grants`, `oauth_codes`, `oauth_tokens`; `OAuthModule` vazio ligado ao `AppModule`; `@modelcontextprotocol/server@2.4.0` no `apps/api/package.json`; `.env.example` documentado.
**Where**: `apps/api/src/config`, `apps/api/src/database/schema.ts`, `apps/api/drizzle/`, `apps/api/src/oauth/oauth.module.ts`
**Depends on**: None
**Reuses**: Padrão de config e migração existentes
**Requirement**: — (infra de MCPS-01..08)
**Model**: haiku

**Done when**:

- [ ] A API sobe com e sem a variável; a migração aplica em PGlite e Postgres; `pnpm build` passa.

**Tests**: none
**Gate**: build

### T2: Registro de clientes e CIMD

**What**: `OAuthClientsService` com `register` (RFC 7591) e `resolve(clientId)` (UUID registrado ou URL CIMD buscada com as proteções de SSRF e cache de 24 h); `POST /api/oauth/register` público com limite por IP.
**Where**: `apps/api/src/oauth/oauth-clients.service.ts`, `oauth.controller.ts`
**Depends on**: T1
**Reuses**: `LoginThrottleService` como modelo de limite
**Requirement**: MCPS-02, MCPS-05
**Model**: sonnet

**Done when**:

- [ ] Registro válido devolve `client_id`; `redirect_uris` `http` fora de localhost, vazio ou com fragmento é recusado.
- [ ] CIMD válido resolve; `client_id` divergente, `http`, IP privado, redirect, corpo > 64 KB e prazo estourado são recusados.

**Tests**: integration
**Gate**: full

### T3: Metadados `.well-known`

**What**: Os dois documentos de metadados, fora do prefixo `api` e excluídos do serve-static; 404 com MCP desligado.
**Where**: `apps/api/src/oauth/oauth-metadata.controller.ts`, `apps/api/src/app.factory.ts`, `apps/api/src/web`
**Depends on**: T1
**Reuses**: `buildOAuthProtectedResourceMetadata` do SDK
**Requirement**: MCPS-02
**Model**: sonnet

**Done when**:

- [ ] Supertest no app com o SPA servido recebe JSON (não o `index.html`) nos dois caminhos, com `S256`, endpoints absolutos sobre `NINBI_PUBLIC_URL` e `resource` = `<url>/mcp`.

**Tests**: integration
**Gate**: full

### T4: Autorização e emissão de tokens

**What**: `GET /api/oauth/authorize/info`, `POST /api/oauth/authorize` (sessão), `POST /api/oauth/token` (código e refresh com rotação), `POST /api/oauth/revoke`; grants únicos por usuário + cliente; reuso revoga o grant; logs `OAuth`.
**Where**: `apps/api/src/oauth/oauth-authorize.service.ts`, `oauth-tokens.service.ts`, `oauth.controller.ts`
**Depends on**: T2, T3
**Reuses**: `SessionGuard`, hash de `SessionService`, `Clock`
**Requirement**: MCPS-03, MCPS-04, MCPS-05
**Model**: sonnet

**Done when**:

- [ ] Fluxo feliz emite access (1 h) e refresh (30 d) e o refresh gira.
- [ ] Cada recusa de MCPS-05 é coberta (recusa do usuário, verifier errado, código reusado — que revoga o grant —, redirect divergente, resource divergente, código vencido) e nenhuma emite token.
- [ ] Senha provisória e sessão ausente recebem 401/403 em `authorize`.

**Tests**: unit + integration
**Gate**: full

### T5: Verificador de token

**What**: `NinbiTokenVerifier` (`OAuthTokenVerifier`) → `AuthInfo` com o `SessionUser` atual; `last_used_at` com throttle; desativar usuário revoga grants.
**Where**: `apps/api/src/oauth/oauth-token-verifier.ts`, `apps/api/src/users`
**Depends on**: T4
**Reuses**: Consulta de usuário de `SessionService.resolve`
**Requirement**: MCPS-06, MCPS-07
**Model**: sonnet

**Done when**:

- [ ] Token vencido, revogado, de grant revogado, de usuário inativo, de usuário com senha provisória ou de outro `resource` é recusado; papel alterado aparece na chamada seguinte.

**Tests**: integration
**Gate**: full

### T6: API de aplicativos autorizados

**What**: `GET /api/oauth/grants` (próprios; `?all=1` com `users.manage`) e `DELETE /api/oauth/grants/:id`; DTO em `packages/contracts/src/oauth.ts`.
**Where**: `apps/api/src/oauth/oauth-grants.controller.ts`, `packages/contracts/src/oauth.ts`
**Depends on**: T4
**Reuses**: `RequirePermission`, `hasPermission`
**Requirement**: MCPS-07, MCPS-08
**Model**: sonnet

**Done when**:

- [ ] Editor lista e revoga só os seus; Admin lista e revoga de todos; revogar invalida access e refresh na hora.

**Tests**: integration
**Gate**: full

### T7: Endpoint `/mcp` e fábrica do servidor

**What**: Controller Express → `Request` web, `requireBearerAuth`, validação de `Origin`, corpo até 1 MB, limite por grant, `createMcpHandler` sem estado; `NinbiMcpServerFactory` registrando ferramentas por papel; `Logger('Mcp')`; helper `toolResult` / `toolError` a partir de `AppError`.
**Where**: `apps/api/src/mcp-server/`
**Depends on**: T5
**Reuses**: `AppError`, `hasPermission`
**Requirement**: MCPS-01, MCPS-06
**Model**: sonnet

**Done when**:

- [ ] Sem token: 401 com `WWW-Authenticate` e `resource_metadata` certo. Com token: `initialize` e `tools/list` respondem pelo `@modelcontextprotocol/client` real; Viewer vê só ferramentas de leitura; `Origin` estranho é recusado; MCP desligado responde 404.

**Tests**: integration
**Gate**: full

### T8: Ferramentas de conexão

**What**: `list_connections`, `get_connection_schema`, `test_connection`, `create_connection` com `outputSchema`, annotations e o aviso de senha.
**Where**: `apps/api/src/mcp-server/tools/connection-tools.ts`
**Depends on**: T7
**Reuses**: `ConnectionsService`, `SchemaQueryService`, `SchemaRefreshService`, `connectionCreateSchema`
**Requirement**: MCPS-09, MCPS-10, MCPS-11, MCPS-12, MCPS-13, MCPS-14, MCPS-15, MCPS-16
**Model**: sonnet

**Done when**:

- [ ] Admin cria uma conexão de teste e o schema fica `READY`; teste com banco fora do ar não grava; Editor é recusado em `create`/`test`; Viewer em `list`/`schema`.
- [ ] Nenhuma resposta (inclusive de erro) contém a senha informada — assert pela string literal da senha no JSON inteiro.
- [ ] A descrição de `create_connection` contém o aviso.

**Tests**: integration
**Gate**: full

### T9: `applyOperations`

**What**: Função pura das 13 operações sobre o rascunho, com refs, tudo-ou-nada, validação de config por visualização e de cross-filter, validador somente leitura por tipo de conexão, layout por `placeWidget`, regras para widgets de fonte MCP; zod das operações em `packages/contracts/src/mcp-server.ts`.
**Where**: `apps/api/src/mcp-server/dashboard-operations.ts`, `packages/contracts/src/mcp-server.ts`
**Depends on**: T7
**Reuses**: `widget-config.ts`, `filters.ts`, `read-only-cypher.ts`, `read-only-sql.ts`, `placeWidget`
**Requirement**: MCPS-20, MCPS-22
**Model**: sonnet

**Done when**:

- [ ] Cada operação tem teste de sucesso e de alvo inexistente; criar **e** alterar widget são cobertos (L-006); consulta com escrita recusa a lista inteira com `operationIndex`; widget de fonte MCP só aceita mover, remover e título.

**Tests**: unit
**Gate**: quick

### T10: Ferramentas de dashboard e teste da consulta

**What**: `list_dashboards`, `get_dashboard`, `create_dashboard`, `edit_dashboard`; `WidgetProbeService` (`maxRows: 1`, até 20, sem linhas); descrições geradas de `WIDGET_VISUALIZATIONS` e dos configs.
**Where**: `apps/api/src/mcp-server/tools/dashboard-tools.ts`, `widget-probe.service.ts`
**Depends on**: T9
**Reuses**: `DashboardsService`, `DashboardAccessService`, `QueryService.run`
**Requirement**: MCPS-17, MCPS-18, MCPS-19, MCPS-20, MCPS-21, MCPS-23, MCPS-24, MCPS-25, MCPS-26
**Model**: sonnet

**Done when**:

- [ ] Editor lista só próprios e compartilhados; Admin todos; quem só vê recebe recusa ao editar; dashboard sem acesso e inexistente dão o mesmo erro.
- [ ] Versão velha recusa e o dashboard no banco fica igual ao lido antes (comparação com o literal, L-007); a gravação pelo MCP faz o `PUT` da interface com a versão antiga receber 409.
- [ ] Probe devolve as colunas e nenhuma chave `rows` aparece no resultado; consulta que falha grava o widget e devolve o erro.
- [ ] Descrição de `edit_dashboard` lista todas as visualizações de `WIDGET_VISUALIZATIONS`.

**Tests**: integration
**Gate**: full

### T11: Prova com cliente MCP real

**What**: Teste de ponta a ponta na API: registrar cliente, autorizar com sessão, trocar o código, conectar o `@modelcontextprotocol/client` com o token, criar conexão (Admin), criar dashboard com KPI e barras (Editor), revogar e ver a próxima chamada recusada.
**Where**: `apps/api/test/mcp-server/end-to-end.spec.ts`
**Depends on**: T8, T10
**Reuses**: Fixtures de PGlite e fontes de teste
**Requirement**: MCPS-01, MCPS-04, MCPS-07, MCPS-10, MCPS-19, MCPS-20
**Model**: sonnet

**Done when**:

- [ ] O teste passa do registro à revogação sem atalho no banco.

**Tests**: integration
**Gate**: full

### T12: Página de autorização

**What**: Rota `/oauth/autorizar` (fora do shell, como `/entrar`): sem sessão leva ao login com `next` e volta; mostra app, usuário e o que ele poderá fazer conforme o papel; "Autorizar" e "Recusar" seguem a URL devolvida; erro de cliente sem redirect.
**Where**: `apps/web/src/features/oauth/AuthorizePage.tsx`, `apps/web/src/app/router.tsx`, `packages/contracts/src/messages.ts`
**Depends on**: T4
**Reuses**: `LoginPage`, componentes de card e botão
**Requirement**: MCPS-03, MCPS-05
**Model**: sonnet

**Done when**:

- [ ] Testes de componente cobrem login e volta, permitir, recusar e cliente inválido.

**Tests**: component
**Gate**: web

### T13: Aba "Aplicativos" em Configurações

**What**: Nova entrada em `SETTINGS_TABS` para todo papel: URL do MCP com botão copiar (ou aviso de `NINBI_PUBLIC_URL` ausente), tabela de aplicativos (nome, autorizado em, último uso, "Revogar" com confirmação); Admin alterna "Todos os usuários". Atualiza os testes de abas existentes (padrão de AD-041).
**Where**: `apps/web/src/features/oauth/AuthorizedAppsTab.tsx`, `apps/web/src/features/settings`
**Depends on**: T6
**Reuses**: Tabela e diálogo de confirmação existentes
**Requirement**: MCPS-08
**Model**: sonnet

**Done when**:

- [ ] Editor vê e revoga os seus; Admin vê de todos; lista vazia tem estado vazio com instrução de como conectar.

**Tests**: component
**Gate**: web

### T14: Documentação, prova manual e fechamento

**What**: Seção "Conectar uma IA pelo MCP" em `REQUISITOS.md` (o repositório não tem README) (Claude Code: `claude mcp add --transport http ninbi https://<ninbi>/mcp`; Claude Desktop: conectores personalizados); `.env.example`; `proofs.md` com o fluxo num cliente real; `verification.md`; traceability da spec; Handoff em STATE.md.
**Where**: `REQUISITOS.md`, `.specs/features/mcp-server/`
**Depends on**: T11, T12, T13
**Reuses**: —
**Requirement**: todos (verificação)
**Model**: haiku

**Done when**:

- [ ] `pnpm build; pnpm typecheck; pnpm lint; pnpm test` passam e a prova manual está registrada.

**Tests**: none
**Gate**: build

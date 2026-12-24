# MCP Server Design

**Spec** — [MCP Server Specification](spec.md)

**Status** — Aprovado em 2026-12-21; implementado.

## Architecture Overview

A API NestJS ganha três peças: um **servidor de autorização OAuth 2.1** próprio (o NinBI emite os tokens com o login que já existe), um **endpoint MCP** em `/mcp` que valida o token e monta um `McpServer` por requisição para o usuário dele, e as **ferramentas**, que chamam os services de conexões, schema, dashboards e consultas que a interface já usa. Nenhuma regra de negócio é duplicada: permissão, acesso a dashboard, validação e gravação com versão são os mesmos da interface.

| Approach | Consequence |
| --- | --- |
| **Ferramentas finas sobre os services existentes, servidor de autorização próprio** | Recomendado. Mesmas permissões e validações da interface; um deploy só; o usuário entra com o login do NinBI. Exige implementar authorize, token, register e revoke (o SDK v2 só traz o lado do servidor de recurso). |
| Servidor de autorização externo (Keycloak, Auth0) | Menos código de OAuth, mas mais um serviço para quem instala o NinBI self-hosted (AD-001) e um segundo cadastro de usuários. |
| MCP chamando a API REST por HTTP | Isola o MCP, mas duplica serialização e erros e obriga a converter token OAuth em sessão. |

```mermaid
sequenceDiagram
    actor U as Usuário
    participant C as Cliente MCP
    participant W as NinBI Web
    participant A as NinBI API
    participant DB as PostgreSQL do NinBI
    C->>A: POST /mcp (sem token)
    A-->>C: 401 + WWW-Authenticate resource_metadata
    C->>A: GET /.well-known/oauth-protected-resource/mcp
    C->>A: GET /.well-known/oauth-authorization-server
    C->>A: POST /api/oauth/register (ou client_id = URL do CIMD)
    C->>W: Abre /oauth/autorizar?client_id&redirect_uri&code_challenge&resource
    U->>W: Login do NinBI (se preciso) e "Autorizar"
    W->>A: POST /api/oauth/authorize (cookie de sessão)
    A->>DB: Grava grant e código (PKCE, 60 s, uso único)
    A-->>W: URL de redirect com code
    W-->>C: Redireciona para redirect_uri?code&state
    C->>A: POST /api/oauth/token (code + code_verifier)
    A-->>C: access_token (1 h) + refresh_token (30 d, rotativo)
    C->>A: POST /mcp tools/call (Bearer)
    A->>DB: Resolve token -> grant -> usuário ativo e papel
    A->>A: Ferramenta chama ConnectionsService / DashboardsService / QueryService
    A-->>C: structuredContent + texto
```

## Code Reuse Analysis

| Existing component | Location | Use |
| --- | --- | --- |
| Sessão e usuário | `apps/api/src/auth/session.service.ts` | A tela de consentimento usa a sessão por cookie; o hash SHA-256 de token opaco é o mesmo padrão para códigos e tokens OAuth. `SessionUser` é o usuário das ferramentas. |
| Matriz de papéis | `packages/contracts/src/roles.ts` (`hasPermission`) | Cada ferramenta declara a permissão exigida; checada a cada chamada com o papel atual do usuário. |
| Conexões | `apps/api/src/connections/connections.service.ts` (`list`, `testNew`, `create`) | `list_connections`, `test_connection`, `create_connection`. `create` já testa, cifra a senha e inicia o schema. |
| Schema | `apps/api/src/schema/schema-query.service.ts` (`get`) e `schema-refresh.service.ts` (`state`) | `get_connection_schema`. |
| Acesso a dashboard | `apps/api/src/dashboard-access/dashboard-access.service.ts` | `assert(user, id, 'view' / 'edit')` e `sidebarDashboardIds` para listar. 404 igual para "não existe" e "sem acesso" (MCPS-23). |
| Dashboards | `apps/api/src/dashboards/dashboards.service.ts` (`create`, `get`, `save`, `listAll`) | Criar, ler e gravar com versão (AD-043). |
| Contratos | `packages/contracts/src/dashboards.ts`, `widget-config.ts`, `filters.ts`, `connections.ts` | Schemas zod das entradas das ferramentas (`connectionCreateSchema`, `dashboardSaveSchema`, configs por visualização). |
| Validadores e execução | `apps/api/src/queries/read-only-*.ts`, `query.service.ts` (`run`) | Recusa de escrita antes de gravar (MCPS-22) e execução única para devolver colunas (MCPS-26). |
| Posição de widget | `apps/api/src/assistant/widget-placement.ts` (`placeWidget`) | Layout automático quando a IA não informa `layout`. |
| Cifragem | `CryptoService` (AD-032) | Já usado por `ConnectionsService.create`; nada novo. |

## Components

| Component | Location | Interface and behavior |
| --- | --- | --- |
| Config pública | `apps/api/src/config` | Nova variável `NINBI_PUBLIC_URL` (ex.: `https://bi.empresa.com`, sem barra no fim). Sem ela o MCP fica desligado: `/mcp` e os `.well-known` respondem 404 e a aba "Aplicativos" mostra o aviso. É a base de `issuer`, `resource` (`<url>/mcp`) e dos endpoints nos metadados. Não se deriva do cabeçalho `Host`. |
| Metadados | `apps/api/src/oauth/oauth-metadata.controller.ts` | `GET /.well-known/oauth-protected-resource/mcp` (RFC 9728, `resource`, `authorization_servers`, `scopes_supported: ['ninbi']`) e `GET /.well-known/oauth-authorization-server` (RFC 8414: `authorization_endpoint` = página web `/oauth/autorizar`, `token_endpoint`, `registration_endpoint`, `revocation_endpoint`, `code_challenge_methods_supported: ['S256']`, `grant_types_supported: ['authorization_code','refresh_token']`, `token_endpoint_auth_methods_supported: ['none']`, `client_id_metadata_document_supported: true`). Fora do prefixo `api` (`setGlobalPrefix('api', { exclude })`) e antes do fallback do SPA. Usa `buildOAuthProtectedResourceMetadata` do SDK. |
| Registro de clientes | `apps/api/src/oauth/oauth-clients.service.ts` | `POST /api/oauth/register` (RFC 7591, público, limitado por IP): aceita `client_name`, `redirect_uris` (https, ou `http://localhost`/`127.0.0.1` com qualquer porta), `grant_types`, `token_endpoint_auth_method: none`; devolve `client_id` UUID. CIMD: `client_id` que é URL `https` é buscado uma vez (prazo 5 s, até 64 KB, sem redirect, recusa IP privado/loopback), validado (`client_id` do documento igual à URL) e guardado em cache por 24 h. Só clientes públicos com PKCE; sem `client_secret`. |
| Autorização | `apps/api/src/oauth/oauth-authorize.service.ts` + página `apps/web/src/features/oauth/AuthorizePage.tsx` | `GET /api/oauth/authorize/info?…` (sessão) valida `client_id`, `redirect_uri` exatamente registrado, `response_type=code`, `code_challenge_method=S256`, `resource` = `<url>/mcp` e devolve nome do app e o usuário. `POST /api/oauth/authorize` `{ …params, decision: 'allow' \| 'deny' }` cria ou reaproveita o grant (usuário + cliente), grava o código (hash, 60 s, uso único) e devolve a URL de redirect com `code` e `state` (ou `error=access_denied`). Erro em `client_id`/`redirect_uri` nunca redireciona (mostra erro na página). Rota web pública que leva ao login e volta (`?next=`). Senha provisória bloqueia, como hoje. |
| Tokens | `apps/api/src/oauth/oauth-tokens.service.ts` | `POST /api/oauth/token` (`application/x-www-form-urlencoded`, público): `authorization_code` confere código não usado e não vencido, `client_id`, `redirect_uri`, `code_verifier` (S256) e `resource`; reuso do código revoga o grant inteiro. `refresh_token` gira: o novo invalida o anterior; reuso de um refresh já girado revoga o grant. Access token opaco 1 h, refresh 30 d; ambos aleatórios de 32 bytes, guardados como SHA-256. `POST /api/oauth/revoke` (RFC 7009). Erros no formato OAuth (`invalid_grant`, `invalid_request`, `invalid_client`). |
| Verificação de token | `apps/api/src/oauth/oauth-token-verifier.ts` | Implementa `OAuthTokenVerifier` do SDK: hash → token de acesso não vencido → grant não revogado → usuário `ACTIVE` e sem senha provisória; atualiza `last_used_at` do grant (no máximo 1 vez por minuto). Devolve `AuthInfo` com `extra.user: SessionUser`, `resource` e `clientId`. Token de outro `resource` é recusado (MCPS-06). |
| Endpoint MCP | `apps/api/src/mcp-server/mcp-http.controller.ts` | `POST /mcp` (e `GET`/`DELETE` respondem 405, sem SSE): converte Express → `Request` web, aplica `requireBearerAuth` do SDK (401 com `WWW-Authenticate: Bearer resource_metadata="<url>/.well-known/oauth-protected-resource/mcp"`), valida `Origin` quando presente, e chama `createMcpHandler(factory)` em modo sem estado (uma instância por requisição, nenhuma sessão MCP guardada). Corpo até 1 MB. Limite de 120 chamadas por minuto por grant (429). |
| Fábrica do servidor | `apps/api/src/mcp-server/ninbi-mcp-server.ts` | `factory(ctx)` lê `ctx.authInfo.extra.user` e registra só as ferramentas permitidas ao papel (a lista já mostra ao Viewer só leitura); cada handler revalida a permissão. `serverInfo: { name: 'ninbi', version }` e `instructions` curtas em pt-BR com o fluxo esperado (listar conexões → ler schema → criar dashboard → editar). |
| Ferramentas de conexão | `apps/api/src/mcp-server/tools/connection-tools.ts` | Ver tabela de ferramentas. |
| Ferramentas de dashboard | `apps/api/src/mcp-server/tools/dashboard-tools.ts` e `dashboard-operations.ts` | `edit_dashboard` aplica uma lista de operações, em ordem e tudo ou nada, a uma cópia do dashboard lido e grava pelo `DashboardsService.save` com a `version` informada. Função pura `applyOperations(draft, ops, newId)` testável sem banco. |
| Teste da consulta | `apps/api/src/mcp-server/widget-probe.service.ts` | Para cada widget criado ou com consulta alterada: validador somente leitura do tipo da conexão (recusa = erro de campo e nada é gravado, MCPS-22); se passa, `QueryService.run` com `maxRows: 1`, prazo padrão e os valores padrão dos filtros (ou `null`); devolve `{ widgetId, columns }` ou `{ widgetId, error }` — nunca linhas (MCPS-26). Erro de execução não impede a gravação: a IA recebe o erro e corrige. |
| Aplicativos autorizados | `apps/api/src/oauth/oauth-grants.controller.ts` + `apps/web/src/features/oauth/AuthorizedAppsTab.tsx` | `GET /api/oauth/grants` (os do usuário; `?all=1` exige `users.manage` e traz o nome do usuário), `DELETE /api/oauth/grants/:id` (dono ou `users.manage`) revoga o grant e seus tokens. Aba "Aplicativos" em Configurações para todo papel, com a URL do MCP para copiar e a lista (nome, data, último uso, "Revogar"). |
| Log | `Logger('Mcp')` | `mcp tool=<nome> user=<id> client=<clientId> result=<ok\|error\|denied> durationMs=<n>`; nunca argumentos (MCPS-16). `Logger('OAuth')` para registro, autorização, emissão, reuso detectado e revogação. |

### Ferramentas

Nomes em inglês snake_case (convenção dos clientes MCP); descrições e mensagens em pt-BR. Todas devolvem `structuredContent` com `outputSchema` declarado e o mesmo JSON em `content[0].text`. Erros de negócio voltam como resultado com `isError: true` e `{ code, message, fieldErrors? }` (os `AppError` de hoje), para a IA corrigir; erro de protocolo só para argumentos que não passam no schema da ferramenta.

| Tool | Permissão | Annotations | Entrada → Saída |
| --- | --- | --- | --- |
| `list_connections` | `connections.read` | readOnly | — → `{ connections: [{ id, name, type, language, schemaStatus }] }` (MCPS-09) |
| `get_connection_schema` | `connections.read` | readOnly | `{ connectionId }` → `{ status, schema? }`; sem documento: `status` e `retryAfterSec: 5` (MCPS-14) |
| `test_connection` | `connections.manage` | readOnly, openWorld | `connectionCreateSchema` → `{ ok: true }` ou erro da conexão (MCPS-12) |
| `create_connection` | `connections.manage` | openWorld | `connectionCreateSchema` → `{ connection }`. Descrição começa com "Atenção: a senha informada aqui passa pelo seu cliente MCP e pela IA dele…" (MCPS-10, MCPS-11, MCPS-15) |
| `list_dashboards` | `dashboards.shared` | readOnly | — → `{ dashboards: [{ id, name, connectionId, permission: 'owner'\|'edit'\|'view' }] }`; Admin vê todos (MCPS-17) |
| `get_dashboard` | `dashboards.shared` | readOnly | `{ dashboardId }` → `DashboardDto` reduzido: nome, conexão, `version`, abas, widgets (`id, title, query, visualization, config, layout, source`), filtros, `refreshIntervalSec` (MCPS-18) |
| `create_dashboard` | `dashboards.create` | — | `{ name, connectionId, operations? }` → cria (MCPS-19) e, com `operations`, aplica como `edit_dashboard`; devolve `{ dashboardId, version, probes }` |
| `edit_dashboard` | `dashboards.shared` + `assert('edit')` | idempotent: false | `{ dashboardId, version, operations[] }` → `{ version, changes[], probes[] }` (MCPS-20 a MCPS-24, MCPS-26) |

Operações de `edit_dashboard` (máx. 50 por chamada), espelhando o vocabulário do assistente (AD-122), mas com a consulta escrita pela IA: `rename_dashboard {name}`, `set_refresh_interval {seconds}`, `set_connection {connectionId}`, `create_tab {ref?, name}`, `rename_tab {tabId, name}`, `remove_tab {tabId}`, `create_widget {tabId\|tabRef, ref?, title, query, visualization, config?, layout?}`, `update_widget {widgetId, title?, query?, visualization?, config?}`, `move_widget {widgetId, tabId?, layout}`, `remove_widget {widgetId}`, `create_filter {ref?, …dashboardFilterSchema}`, `update_filter {filterId, …}`, `remove_filter {filterId}`. Refs ligam operações da mesma chamada (`tabRef`). Qualquer operação inválida (alvo inexistente, config incompatível com a visualização, consulta com escrita, filtro de cross-filter inexistente) recusa a chamada inteira com o índice da operação e o erro; nada é gravado. Widgets de fonte MCP (feature mcp-client) aparecem em `get_dashboard` com `source: 'mcp'` e só aceitam `move_widget`, `remove_widget` e `title`.

A descrição de `create_widget` lista as visualizações (`TABLE` … `MAP`) e o `config` de cada uma gerado a partir de `widget-config.ts` (MCPS-25), para não ficar desatualizada.

## Data Models

Migração `0011_oauth_mcp.sql`:

- `oauth_clients` — `id` (text, PK: UUID do registro ou URL do CIMD), `kind` (`DYNAMIC` \| `METADATA_DOCUMENT`), `name` (até 100), `redirect_uris` (text[]), `metadata_fetched_at`, `created_at`. Clientes sem nenhum grant são apagados 7 dias depois do registro, na limpeza que roda no máximo uma vez por hora, a cada emissão de token ou registro (AD-149).
- `oauth_grants` — `id` UUID, `user_id` FK `ON DELETE CASCADE`, `client_id` FK, `created_at`, `last_used_at`, `revoked_at`. Único ativo por `(user_id, client_id)`. É o "aplicativo autorizado" (MCPS-08).
- `oauth_codes` — `code_hash` PK, `grant_id` FK, `redirect_uri`, `code_challenge`, `resource`, `expires_at`, `used_at`.
- `oauth_tokens` — `token_hash` PK, `grant_id` FK `ON DELETE CASCADE`, `kind` (`ACCESS` \| `REFRESH`), `expires_at`, `replaced_at` (refresh girado), `created_at`. Índice em `grant_id`.
- Desativar um usuário já apaga as sessões (`revokeAllForUser`); passa a revogar também os grants. O verificador ainda recusa usuário não `ACTIVE` mesmo sem isso (MCPS-07).

Nenhuma mudança em conexões, dashboards ou widgets.

## Error Handling Strategy

| Scenario | Handling | User impact |
| --- | --- | --- |
| Sem token, token vencido, revogado ou de outro recurso | 401 + `WWW-Authenticate` com `resource_metadata` e `error="invalid_token"`. | O cliente renova ou refaz a autorização. |
| Papel sem a permissão | Ferramenta não listada; chamada direta devolve `isError` `FORBIDDEN`. | A IA explica que o usuário não pode. |
| Dashboard inexistente ou sem acesso | `isError` `DASHBOARD_NOT_FOUND` nos dois casos. | Não revela existência (MCPS-23). |
| Versão velha | `isError` `DASHBOARD_VERSION_CONFLICT` com a versão atual na mensagem. | A IA relê com `get_dashboard` e reaplica. |
| Operação inválida | `isError` `INVALID_OPERATION` com `operationIndex` e `fieldErrors`. | Nada gravado; a IA corrige a operação. |
| Consulta falha no teste | Gravação acontece; `probes[i].error` com a mensagem de `QueryService`. | A IA corrige com `update_widget`. |
| Banco inacessível ao criar conexão | `isError` com a mensagem de `testNew`. | Nada gravado (MCPS-11). |
| Reuso de código ou de refresh girado | Revoga o grant; `invalid_grant`; log `OAuth reuse`. | O usuário autoriza de novo. |
| CIMD inacessível ou inválido | Página de autorização mostra "Aplicativo não pôde ser identificado". | Sem redirect para URL não confiável. |

## Risks & Concerns

| Concern | Location | Mitigation |
| --- | --- | --- |
| SSRF ao buscar o documento CIMD | `oauth-clients.service.ts` | Só `https`, resolve DNS e recusa IPs privados, loopback e link-local; sem redirect; 5 s; 64 KB; cache 24 h. Teste com servidor local recusado. |
| Fallback do SPA captura `/mcp` e `/.well-known` | `apps/api/src/web` (serve-static) e `app.factory.ts` | Excluir as rotas do prefixo e do `exclude` do serve-static; teste e2e com o build servido. |
| `NINBI_PUBLIC_URL` errado atrás de proxy | Config | Metadados usam só a variável; o README e o `.env.example` explicam. A aba "Aplicativos" mostra a URL efetiva para conferir. |
| A IA recebe dados pelo schema (exemplos de valores) | `get_connection_schema` | O schema já guarda exemplos (AD-039); é o mesmo que o assistente envia ao LLM configurado. Registrado como decisão; quem não quer desliga os exemplos por elemento como hoje. |
| Consulta de teste custosa | `widget-probe.service.ts` | `maxRows: 1`, prazo padrão `NINBI_QUERY_TIMEOUT_MS`, no máximo 20 testes por chamada (os demais voltam `skipped`). |
| CORS e Origin | `mcp-http.controller.ts` | Clientes de desktop não mandam `Origin`; com `Origin`, só o da própria `NINBI_PUBLIC_URL` (proteção contra DNS rebinding pedida pela spec de transporte). |
| SDK v2 em evolução | `package.json` | Fixar `@modelcontextprotocol/server@2.4.0`, a mesma linha do `@modelcontextprotocol/client` já usado. |

## Tech Decisions

| Decision | Choice |
| --- | --- |
| Servidor de autorização | Próprio, dentro da API; tokens opacos com hash (padrão de `sessions`), sem JWT. Revogação imediata sem lista negra. |
| Transporte | Streamable HTTP sem estado (`createMcpHandler`, uma instância por requisição), resposta JSON, sem SSE nem sessão MCP. |
| Escopo | Um escopo só, `ninbi`; o poder vem do papel do usuário, não do escopo. |
| Edição de dashboard | Uma ferramenta com lista de operações tudo-ou-nada sobre a gravação com versão existente, em vez de expor o documento inteiro (evita a IA reescrever widgets que não entendeu, como os de fonte MCP). |
| Consentimento | Página do SPA; o servidor nunca redireciona para `redirect_uri` que não foi validado contra o cliente. |

## Sources

- [MCP Authorization 2025-11-25](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization), [Transports](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports), [Tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools).
- RFC 6749, 7009, 7591, 8414, 8707, 9728; OAuth 2.1 draft; Client ID Metadata Documents draft.
- `@modelcontextprotocol/server@2.4.0`: `createMcpHandler`, `requireBearerAuth`, `OAuthTokenVerifier`, `buildOAuthProtectedResourceMetadata`.
- [STATE.md](../../STATE.md): AD-001, AD-032, AD-039, AD-043, AD-044, AD-045, AD-122, AD-135; novas AD-141 a AD-145.

# mcp-server proofs

**HEAD**: commit deste fechamento (sobre `a1b8e7f`)
**Shell**: bash (Linux), Node 22
**Result**: API 107 arquivos / 598 testes, web 100 arquivos / 606 testes, typecheck e build passam; lint só falha nos arquivos com CRLF que já falhavam antes desta feature.

## Testes automatizados da feature

| Suite | Arquivo | Testes |
| --- | --- | --- |
| api | `apps/api/test/oauth/oauth-units.spec.ts` | 7 (PKCE, redirect, recurso, bloqueio SSRF do CIMD) |
| api | `apps/api/test/oauth/oauth-flow.spec.ts` | 16 (metadados com SPA servido, registro, autorização, tokens, rotação, reuso, CIMD, MCP desligado) |
| api | `apps/api/test/mcp-server/endpoint.spec.ts` | 10 (401 com `resource_metadata`, ferramentas por papel, recurso, vencido/desativado/senha provisória, rebaixamento, Origin, aplicativos) |
| api | `apps/api/test/mcp-server/connection-tools.spec.ts` | 7 |
| api | `apps/api/test/mcp-server/dashboard-operations.spec.ts` | 13 |
| api | `apps/api/test/mcp-server/dashboard-tools.spec.ts` | 9 |
| api | `apps/api/test/mcp-server/end-to-end.spec.ts` | 1 (descoberta, registro, consentimento, PKCE, conexão, dashboard, revogação, só por HTTP com o cliente oficial do SDK) |
| web | `apps/web/src/features/oauth/AuthorizePage.test.tsx` | 5 |
| web | `apps/web/src/features/oauth/AuthorizedAppsTab.test.tsx` | 4 |

## Prova manual: API compilada sobre Postgres 16 com o cliente OAuth do SDK MCP

`node apps/api/dist/main.js` com `NINBI_PUBLIC_URL=http://127.0.0.1:8090`, banco novo migrado por `dist/database/migrate-cli.js` (as quatro tabelas `oauth_*` criadas no Postgres real) e o SPA servido por `WEB_DIST_DIR`. O cliente é o `StreamableHTTPClientTransport` do `@modelcontextprotocol/client@2.4.0` com um `OAuthClientProvider`: ele descobre o servidor pelo 401, registra-se, gera PKCE e troca o código sozinho; o script só "clica" em Autorizar com a sessão do Admin. A conexão criada aponta para um banco `loja` real no mesmo Postgres.

```
• setup admin 201
• registro dinâmico: client_id 5898a594-e6cf-4057-b2a2-2ff3a3630a4b
• autorização pedida em /oauth/autorizar resource= http://127.0.0.1:8090/mcp method= S256
• tela de consentimento 200 {"clientId":"5898a594-…","clientName":"Prova SDK","redirectOrigin":"http://127.0.0.1:33418","userName":"Prova","role":"ADMIN"}
• volta para o cliente com code, state ok? true iss= http://127.0.0.1:8090
• primeira conexão sem token: UnauthorizedError
• tokens recebidos: expires_in 3600 refresh? true
• conectado a ninbi
• ferramentas: list_connections, get_connection_schema, test_connection, create_connection, list_dashboards, get_dashboard, create_dashboard, edit_dashboard
• create_connection -> {"id":"5fede339-…","name":"Loja","type":"POSTGRES","language":"SQL","schemaStatus":"READING"}
• get_connection_schema -> READY [["public.pedidos",["id","mes","valor"]]]
• create_dashboard -> {"version":2,"changes":["Widget criado: Por mês","Widget criado: Quebrado"],"probes":[{"title":"Por mês","columns":["mes","total"]},{"title":"Quebrado","error":{"code":"QUERY_FAILED","message":"relation \"nao_existe\" does not exist"}}]}
• edit_dashboard -> {"version":3,"changes":["Aba criada: Detalhe","Atualização automática: 300 s"],"probes":[]}
• versão velha -> true DASHBOARD_VERSION_CONFLICT
• interface vê: Painel da prova abas Aba 1/Detalhe intervalo 300 versão 3
• aplicativos autorizados: Prova SDK (último uso registrado)
• revogar 204
• chamada depois de revogar -> 401 Bearer error="invalid_token", error_description="Token invalido, vencido ou revogado", resource_metadata="http://127.0.0.1:8090/.well-known/oauth-protected-resource/mcp"
• alguma resposta contém a senha ou linhas? false false
```

Log da API na mesma execução (uma linha por chamada, sem argumentos):

```
mcp tool=create_connection user=ed5f9d66-… client=5898a594-… result=ok durationMs=28
mcp tool=create_dashboard user=ed5f9d66-… client=5898a594-… result=ok durationMs=70
mcp tool=edit_dashboard user=ed5f9d66-… client=5898a594-… result=error durationMs=13
```

**Achado da prova, corrigido**: a primeira execução mostrou `error_description="Token inv lido…"`. Cabeçalho HTTP só leva ASCII e o acento chegava corrompido. A descrição ficou sem acento e `endpoint.spec.ts` agora exige `WWW-Authenticate` só com ASCII.

**Não provado aqui**: Claude Desktop, claude.ai e Cursor de verdade (precisam de navegador e de um endereço público).

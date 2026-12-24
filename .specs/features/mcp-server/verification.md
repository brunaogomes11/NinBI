# MCP Server verification

**Verdict**: PASS, com ressalvas abaixo
**Proofs**: `proofs.md`
**Verifier**: o próprio autor (não houve revisão independente por sub-agente nesta rodada; fica pendente se o usuário quiser o padrão das demais features)

## Checks

| Criterion | Test | Holds |
| --- | --- | --- |
| MCPS-01 | `apps/api/test/mcp-server/endpoint.spec.ts` "sem token responde 401…" e "com token o initialize…" | yes. 401 com `resource_metadata` exato e `invalid_token`; cliente real do SDK conecta e lista. |
| MCPS-02 | `apps/api/test/oauth/oauth-flow.spec.ts` metadados, registro dinâmico, CIMD | yes. Campos RFC 8414/9728 conferidos um a um; o SPA continua servindo `/oauth/autorizar`; CIMD com cache de 24 h contado por chamadas ao buscador. |
| MCPS-03 | `oauth-flow.spec.ts` sessão e senha provisória; `AuthorizePage.test.tsx` login e volta | yes. Sem sessão 401 na API e login com `voltar` na web; volta com os mesmos parâmetros. |
| MCPS-04 | `oauth-flow.spec.ts` "o código vira access de 1 h e refresh que gira" | yes. `expires_in` 3600, `no-store`, refresh novo diferente, reuso revoga o refresh novo também. |
| MCPS-05 | `oauth-units.spec.ts`, `oauth-flow.spec.ts` (recusa, cliente/redirect/recurso inválidos, verifier/redirect/cliente/recurso/vencido na troca, reuso do código), `AuthorizePage.test.tsx` | yes. Cada rejeição em caso próprio; reuso do código revoga o grant. |
| MCPS-06 | `endpoint.spec.ts` "token emitido para outro recurso é recusado" | yes, parcial. Troca `publicUrl` em execução; o token com `resource` antigo é recusado. |
| MCPS-07 | `endpoint.spec.ts` vencido/desativado/senha provisória/rebaixamento; `oauth-flow.spec.ts` RFC 7009 e desativar usuário | yes. |
| MCPS-08 | `endpoint.spec.ts` aplicativos; `AuthorizedAppsTab.test.tsx` | yes. Revogar corta a chamada seguinte e o refresh; o grant de outro usuário dá 404; Admin vê e revoga de todos. |
| MCPS-09 | `connection-tools.spec.ts` "…a lista não traz senha" | yes. A entrada da lista é comparada inteira (`toEqual`). |
| MCPS-10 | `connection-tools.spec.ts` criação e campo inválido; `end-to-end.spec.ts` | yes. Senha gravada cifrada e decifrável. |
| MCPS-11 | `connection-tools.spec.ts` "teste falho não grava a conexão" | yes. |
| MCPS-12, MCPS-13 | `endpoint.spec.ts` ferramentas por papel; `connection-tools.spec.ts` recusa de Editor e Viewer | yes. Fora do papel a ferramenta nem é registrada (erro de protocolo "Tool … not found"). |
| MCPS-14 | `connection-tools.spec.ts` schema pronto, exemplo desligado, nunca lido | yes. |
| MCPS-15 | `connection-tools.spec.ts` descrição com o aviso | yes. |
| MCPS-16 | `connection-tools.spec.ts` "nenhuma resposta… contém a senha" | yes. Todas as respostas da suíte, inclusive erros. |
| MCPS-17 | `dashboard-tools.spec.ts` lista | yes. |
| MCPS-18 | `dashboard-tools.spec.ts` leitura | yes. |
| MCPS-19 | `dashboard-tools.spec.ts` criação e Viewer | yes. O dashboard aparece no GET da interface e na sidebar. |
| MCPS-20 | `dashboard-operations.spec.ts` (criar e alterar widget, abas, filtros, mover) e `dashboard-tools.spec.ts` | yes. Criação e alteração de widget cobertas separadamente (L-006). |
| MCPS-21, MCPS-24 | `dashboard-tools.spec.ts` "versão velha é recusada sem alterar nada…" | yes. Banco igual ao lido antes (L-007) e PUT da interface com versão velha recebe 409. |
| MCPS-22 | `dashboard-operations.spec.ts` escrita, config, cross-filter; `dashboard-tools.spec.ts` | yes. Recusa com índice da operação e nada gravado. |
| MCPS-23 | `dashboard-tools.spec.ts` "quem só vê é recusado…" | yes. Sem acesso e inexistente dão a mesma resposta. |
| MCPS-25 | `dashboard-tools.spec.ts` descrição | yes. Todas as visualizações de `WIDGET_VISUALIZATIONS`. |
| MCPS-26 | `dashboard-tools.spec.ts` sondagem e "nenhuma resposta traz linhas" | yes. `maxRows` 1 conferido no gateway; colunas ou erro, sem linhas. |

## Ressalvas

- Revisão independente não feita (ver Verifier).
- Clientes reais com navegador (Claude Desktop, claude.ai, Cursor) não testados; ver `proofs.md`.
- `pnpm lint` falha em arquivos com fim de linha CRLF que já falhavam antes desta feature: `apps/api/src/connections/connections.controller.ts`, `connections.service.ts`, `apps/api/src/mcp/mcp-connections.controller.ts`, `apps/api/src/schema/sql-schema-reader.ts`, `apps/api/src/sources/dialects.ts`, `packages/contracts/src/connections.ts` e alguns testes. Nenhum arquivo desta feature tem erro de lint.

## Revisão do PR (2026-12-22)

Os cinco bloqueios e as três sugestões da revisão foram corrigidos (AD-147), cada um com teste que falha sem a correção:

| Achado | Teste |
| --- | --- |
| Erro da sondagem com valor do banco | `dashboard-tools.spec.ts` "erro de execução com valor do banco chega à IA só com o código"; o gateway falso agora lança `SourceGatewayError` com código, como os drivers |
| Criação recusada deixa dashboard vazio | `dashboard-tools.spec.ts` "criação com operação recusada não deixa dashboard gravado" |
| Limite de registro global atrás de proxy | `oauth-proxy.spec.ts` |
| Corpo acima de 100 KB dá 500 | `endpoint.spec.ts` "corpo até 1 MB passa; acima disso responde 413" |
| Complexidade e formato no lint | `pnpm lint` limpo, sem mudar o teto do `biome.json` |
| Prazo total da sondagem | `widget-probe.spec.ts` |
| `set_connection` sem revalidar filtros | `dashboard-operations.spec.ts` "trocar a conexão revalida também as opções de filtro por consulta" |
| Tokens e códigos vencidos nunca apagados | `oauth-flow.spec.ts` "limpeza de tokens e códigos vencidos" |

Pergunta da revisão, respondida "Sim revogar" (AD-148): trocar a própria senha e receber senha provisória revogam os aplicativos. Testes em `endpoint.spec.ts` ("trocar a própria senha revoga os aplicativos…", "senha errada na troca não revoga nada", "a senha provisória do Admin revoga os aplicativos…"); os dois de revogação falham sem a correção.

## Segunda revisão (2026-12-22)

Aprovar com ressalvas, sem bloqueios. As quatro sugestões foram aplicadas (AD-149):

| Sugestão | Teste |
| --- | --- |
| Sem proteção contra iframe | `test/web/web.spec.ts` "nenhuma página abre dentro de iframe de outro site" |
| Clientes nunca autorizados acumulam | `oauth-flow.spec.ts` "cliente registrado e nunca autorizado some depois de uma semana" |
| Sondagem registrada como truncada | `query.service.sql.spec.ts` "limite menor pedido por quem chama…" |
| "Copiar" quebra sem HTTPS | `AuthorizedAppsTab.test.tsx` "sem a área de transferência…" |

Pergunta respondida: `get_dashboard` continua devolvendo os filtros completos (AD-150).

## Terceira revisão (2026-12-24)

Revisão publicada no PR sobre `38f276b`: 2 bloqueios e 4 sugestões, corrigidos em AD-151 (o prazo dos clientes sem uso já estava em AD-149; o design passou a dizer 7 dias).

| Achado | Teste |
| --- | --- |
| Troca de senha mantém outras sessões | `password.spec.ts` "PWD-01 trocar a senha encerra as outras sessões…" e "PWD-02 senha atual incorreta não encerra nenhuma sessão" |
| Descrição ensina `:parametro` / `@parametro` | `dashboard-tools.spec.ts` "MCPS-25 a descrição ensina filtros como $parametro…" |
| Filtro sem valor padrão recusado | `dashboard-operations.spec.ts` "MCPS-20 filtro sem valor padrão recebe o vazio do tipo…" e "só renomear o filtro mantém o valor padrão" |
| `/mcp/` acima de 100 KB dá 500 | `endpoint.spec.ts` "corpo até 1 MB passa…" (agora também `/mcp/` e `/MCP`) |
| Widgets sobrepostos | `dashboard-operations.spec.ts` "MCPS-22 widget posto em cima de outro…" e "trocar dois widgets de lugar…" |

Os cinco testes que cobrem as mudanças de código falham sem elas.

# MCP Server Specification

**Approved** — 2026-12-21 - user: "Aprovar spec" (Q1–Q3 com os padrões propostos)

## Problem Statement

Hoje só se cria e altera dashboards do NinBI pela interface (ou pelo assistente interno, que usa o LLM configurado no NinBI). Quem trabalha com uma IA própria — Claude Desktop, Claude Code, Cursor — não tem como pedir a ela que cadastre uma conexão de banco ou monte e atualize um dashboard do NinBI. O NinBI precisa expor essas ações como servidor MCP, com o mesmo controle de acesso da interface.

## Goals

- [ ] Um cliente MCP se conecta ao NinBI pela URL `/mcp` e autoriza o acesso pelo login do NinBI (OAuth 2.1), sem copiar senhas ou tokens à mão.
- [ ] A IA do cliente lista, cria e testa conexões de banco e lê o schema delas, respeitando o papel do usuário.
- [ ] A IA do cliente cria dashboards e altera abas, widgets, filtros e o intervalo de atualização, e o resultado aparece na interface do NinBI como se o usuário tivesse feito a mudança.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Executar consultas avulsas (SQL/Cypher) pelo MCP | Não escolhido para a primeira versão. Ver a pergunta aberta Q1 sobre o teste da consulta ao salvar um widget. |
| Repassar pedidos ao assistente de IA interno do NinBI | Não escolhido para a primeira versão. |
| Gerenciar usuários, equipes, compartilhamentos e a configuração do LLM pelo MCP | Fora do pedido ("criação de dashboards, conexao de bancos, atualização de dashboards"). |
| Cadastrar conexões do tipo servidor MCP (feature mcp-client) pelo MCP | O pedido fala de bancos; conexões MCP continuam só pela interface. |
| Transporte stdio / pacote npx | Decidido HTTP em `/mcp` na própria API. |
| Token pessoal colado à mão | Decidido OAuth 2.1. |

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Transporte | Streamable HTTP em `/mcp`, na API NestJS, no mesmo deploy e porta. | Reaproveita serviços, validações e permissões existentes. | y — usuário |
| Autenticação | OAuth 2.1 com PKCE; o NinBI é o servidor de autorização e publica os metadados de recurso protegido e de autorização exigidos pela spec MCP. O usuário entra com o login atual do NinBI e confirma o acesso numa tela de consentimento. | Exigência da spec MCP para servidores HTTP com autorização. | y — usuário (OAuth); detalhes no design |
| Registro do cliente | Aceitar Client ID Metadata Documents e registro dinâmico (RFC 7591), para funcionar com os clientes atuais sem cadastro manual. | Os clientes MCP populares usam um dos dois. | y — Q2 |
| Identidade e permissões | O token age como o usuário que autorizou, com as permissões do papel dele no momento de cada chamada (Admin, Editor, Viewer). Desativar o usuário ou rebaixar o papel vale na próxima chamada. | Mesmo modelo da interface; nenhuma permissão nova. | y — aprovação da spec |
| Senha de banco | A ferramenta de criar conexão aceita a senha, com aviso na descrição de que ela passa pelo cliente MCP. A senha é cifrada pelo `CryptoService` e nunca é devolvida. | Escolha do usuário. | y — usuário |
| Gravação de dashboard | As alterações passam pela mesma gravação inteira com controle de versão da interface (AD-043); versão velha é recusada e a IA precisa ler de novo. | Evita que a IA sobrescreva uma edição feita na interface ao mesmo tempo. | y — aprovação da spec |
| Q1: teste da consulta ao salvar widget | Ao criar ou alterar um widget, o NinBI valida que a consulta é somente leitura e a executa uma vez, devolvendo à IA só os nomes e tipos das colunas ou o erro (nenhuma linha de dado). | Sem isso a IA salva widgets quebrados sem saber; devolver só colunas evita vazar dados ao provedor do cliente. | y — aprovação da spec |
| Q3: revogar acesso | Em "Configurações", cada usuário vê os aplicativos que autorizou (nome, data, último uso) e revoga qualquer um; o Admin vê e revoga os de todos. | Sem revogação, um token vazado só expira sozinho. | y — aprovação da spec |

**Open questions:** none.

## User Stories

### P1 — Conectar um cliente MCP ao NinBI

**User Story** — Como usuário do NinBI, quero adicionar o NinBI ao meu cliente MCP e autorizar o acesso com meu login para que minha IA trabalhe no NinBI em meu nome.

**Why P1** — Sem autorização nenhuma outra ferramenta pode ser usada.

**Acceptance Criteria**

1. WHEN um cliente MCP chama `/mcp` sem token válido THEN o NinBI SHALL responder 401 com o cabeçalho `WWW-Authenticate` apontando os metadados do recurso protegido. [MCPS-01]
2. WHEN o cliente consulta os metadados do recurso protegido e do servidor de autorização THEN o NinBI SHALL informar os endpoints de autorização, token e registro e o suporte a PKCE `S256`. [MCPS-02]
3. WHEN o usuário abre a tela de autorização sem sessão THEN o NinBI SHALL pedir o login do NinBI e, depois dele, mostrar o nome do aplicativo e o pedido de acesso. [MCPS-03]
4. WHEN o usuário autoriza THEN o NinBI SHALL emitir um token de acesso de curta duração e um token de renovação ligados a esse usuário e a esse cliente. [MCPS-04]
5. IF o usuário recusa, o `code_verifier` não confere, o código já foi usado ou o `redirect_uri` difere do registrado THEN o NinBI SHALL recusar a emissão do token. [MCPS-05]
6. IF o token foi emitido para outro recurso (audience diferente de `/mcp` do NinBI) THEN o NinBI SHALL recusar a chamada. [MCPS-06]
7. IF o usuário dono do token foi desativado ou o acesso do aplicativo foi revogado THEN o NinBI SHALL recusar a chamada seguinte e a renovação. [MCPS-07]
8. WHEN o usuário abre a lista de aplicativos autorizados THEN o NinBI SHALL mostrar cada um com nome, data da autorização e último uso, e permitir revogar. [MCPS-08]

**Independent Test** — Adicionar `https://<ninbi>/mcp` a um cliente MCP real, autorizar pelo navegador, listar as ferramentas, revogar o acesso em Configurações e ver a próxima chamada recusada.

### P1 — Conexões de banco pelo MCP

**User Story** — Como Admin, quero que minha IA cadastre e teste conexões de banco e leia o schema delas; como Editor, quero que ela veja as conexões e seus schemas para montar widgets.

**Why P1** — Um dashboard precisa de uma conexão e do schema para que a IA escreva consultas corretas.

**Acceptance Criteria**

1. WHEN a IA lista as conexões THEN o NinBI SHALL devolver id, nome, tipo, linguagem da consulta e estado do schema de cada conexão de banco, sem senha. [MCPS-09]
2. WHEN um Admin pede para criar uma conexão de banco (Neo4j, PostgreSQL, MySQL ou SQL Server) com dados válidos THEN o NinBI SHALL testá-la, gravá-la como na interface e iniciar a leitura do schema. [MCPS-10]
3. IF o teste da conexão falha THEN o NinBI SHALL recusar a gravação e devolver a mensagem de erro da conexão. [MCPS-11]
4. IF uma conta sem `connections.manage` pede para criar ou testar uma conexão nova THEN o NinBI SHALL recusar. [MCPS-12]
5. IF uma conta sem `connections.read` pede para listar conexões ou ler um schema THEN o NinBI SHALL recusar. [MCPS-13]
6. WHEN a IA pede o schema de uma conexão THEN o NinBI SHALL devolver o schema em cache e seu estado; com o schema ainda em leitura ou nunca lido, SHALL informar o estado para a IA tentar de novo. [MCPS-14]
7. WHEN a ferramenta de criar conexão é listada THEN a descrição dela SHALL avisar que a senha informada passa pelo cliente MCP e pela IA dele. [MCPS-15]
8. Nenhuma resposta de ferramenta SHALL conter senha ou credencial de conexão. [MCPS-16]

**Independent Test** — Pelo cliente MCP, um Admin cria uma conexão PostgreSQL de teste, vê o schema ficar pronto e lê as tabelas; um Editor lista a conexão e é recusado ao tentar criar outra.

### P1 — Criar e alterar dashboards pelo MCP

**User Story** — Como Editor, quero que minha IA crie um dashboard e altere abas, widgets, filtros e o intervalo de atualização para montar painéis sem abrir o editor.

**Why P1** — É o objetivo principal do pedido.

**Acceptance Criteria**

1. WHEN a IA lista os dashboards THEN o NinBI SHALL devolver só os dashboards que o usuário alcança na interface (próprios, compartilhados e, para o Admin, todos), com id, nome e permissão do usuário. [MCPS-17]
2. WHEN a IA lê um dashboard THEN o NinBI SHALL devolver nome, conexão, abas, widgets (título, consulta, visualização, configuração, layout), filtros, intervalo de atualização e versão. [MCPS-18]
3. WHEN um usuário com `dashboards.create` pede para criar um dashboard com nome e conexão THEN o NinBI SHALL criá-lo como na interface (dono é o usuário, primeira aba, fim da sidebar) e devolver o id. [MCPS-19]
4. WHEN a IA cria, altera, move ou remove abas, widgets e filtros, ou muda o intervalo de atualização, num dashboard que o usuário pode editar THEN o NinBI SHALL gravar a mudança com as mesmas validações do `PUT /api/dashboards/:id` e devolver a nova versão. [MCPS-20]
5. IF a IA informa uma versão diferente da gravada THEN o NinBI SHALL recusar a gravação com o erro de conflito e não alterar o dashboard. [MCPS-21]
6. IF a consulta de um widget não é somente leitura, a configuração não combina com a visualização ou um filtro referenciado não existe THEN o NinBI SHALL recusar a gravação com o erro do campo. [MCPS-22]
7. IF o usuário só pode ver o dashboard ou não o alcança THEN o NinBI SHALL recusar a alteração (e a leitura, no segundo caso) sem revelar se o dashboard existe. [MCPS-23]
8. WHEN uma alteração feita pelo MCP é gravada THEN a interface SHALL mostrar o dashboard alterado na próxima abertura, e quem estiver editando receberá o conflito de versão ao salvar. [MCPS-24]
9. WHEN a IA lista as ferramentas THEN as descrições SHALL explicar as visualizações aceitas e o formato do mapeamento de colunas de cada uma, para a IA montar widgets válidos sem tentativa e erro. [MCPS-25]
10. WHEN a IA cria ou altera a consulta de um widget THEN o NinBI SHALL executá-la uma vez e devolver só os nomes das colunas ou o erro da execução, sem nenhuma linha de dado. [MCPS-26]

**Tamanhos de widget** (2026-12-24): as ferramentas informam e aceitam o tamanho P, M ou G de cada widget, e `w`/`h` pedidos viram um desses três. Critérios TAM-26 a TAM-31 em [tamanhos-widgets](../tamanhos-widgets/spec.md).

**Independent Test** — Pelo cliente MCP, pedir "crie um dashboard de vendas com um KPI de total e um gráfico de barras por mês"; abrir o NinBI e ver o painel; editar um widget na interface e conferir que a IA recebe conflito ao gravar com a versão antiga.

## Implicit-Requirement Dimensions

| Dimension | Resolution |
| --- | --- |
| Input validation & bounds | MCPS-20 e MCPS-22 reaproveitam os contratos zod de `packages/contracts`. |
| Failure / partial-failure states | MCPS-11, MCPS-21 e MCPS-22 devolvem o erro como resultado de ferramenta (`isError`), para a IA corrigir. |
| Idempotency / retry / duplicate handling | Gravação por versão (MCPS-21). Criar conexão ou dashboard duas vezes cria dois registros, como na interface. |
| Auth boundaries & rate limits | MCPS-01 a MCPS-07, MCPS-12, MCPS-13, MCPS-23. Limite de chamadas por token: a definir no design. |
| Concurrency / ordering | MCPS-21 e MCPS-24. |
| Data lifecycle / expiry | Tokens de acesso curtos e renovação revogável (MCPS-04, MCPS-07, MCPS-08). |
| Observability | Cada chamada de ferramenta gera uma linha de log com usuário, cliente, ferramenta, resultado e duração, sem argumentos (que podem ter senha). |
| External-dependency failure | MCPS-11 (banco indisponível ao criar conexão). |
| State-transition integrity | MCPS-24: interface e MCP gravam pelo mesmo caminho. |

## Requirement Traceability

<!-- TRACE:START -->

| Requirement ID | Story | Phase | Status |
| --- | --- | --- | --- |
| MCPS-01 | Conectar um cliente MCP ao NinBI | T7 | Verified |
| MCPS-02 | Conectar um cliente MCP ao NinBI | T3 | Verified |
| MCPS-03 | Conectar um cliente MCP ao NinBI | T4 | Verified |
| MCPS-04 | Conectar um cliente MCP ao NinBI | T4 | Verified |
| MCPS-05 | Conectar um cliente MCP ao NinBI | T4 | Verified |
| MCPS-06 | Conectar um cliente MCP ao NinBI | T5 | Verified |
| MCPS-07 | Conectar um cliente MCP ao NinBI | T5 | Verified |
| MCPS-08 | Conectar um cliente MCP ao NinBI | T6 | Verified |
| MCPS-09 | Conexões de banco pelo MCP | T8 | Verified |
| MCPS-10 | Conexões de banco pelo MCP | T8 | Verified |
| MCPS-11 | Conexões de banco pelo MCP | T8 | Verified |
| MCPS-12 | Conexões de banco pelo MCP | T8 | Verified |
| MCPS-13 | Conexões de banco pelo MCP | T8 | Verified |
| MCPS-14 | Conexões de banco pelo MCP | T8 | Verified |
| MCPS-15 | Conexões de banco pelo MCP | T8 | Verified |
| MCPS-16 | Conexões de banco pelo MCP | T8 | Verified |
| MCPS-17 | Criar e alterar dashboards pelo MCP | T10 | Verified |
| MCPS-18 | Criar e alterar dashboards pelo MCP | T10 | Verified |
| MCPS-19 | Criar e alterar dashboards pelo MCP | T10 | Verified |
| MCPS-20 | Criar e alterar dashboards pelo MCP | T9 | Verified |
| MCPS-21 | Criar e alterar dashboards pelo MCP | T10 | Verified |
| MCPS-22 | Criar e alterar dashboards pelo MCP | T9 | Verified |
| MCPS-23 | Criar e alterar dashboards pelo MCP | T10 | Verified |
| MCPS-24 | Criar e alterar dashboards pelo MCP | T10 | Verified |
| MCPS-25 | Criar e alterar dashboards pelo MCP | T10 | Verified |
| MCPS-26 | Criar e alterar dashboards pelo MCP | T10 | Verified |

<!-- TRACE:END -->

**Coverage** — 26 critérios, 26 mapeados para tasks.

## Sources

- Conversa de 2026-12-21 (ver [context.md](context.md)).
- [MCP Client](../mcp-client/spec.md) — "Servidor MCP do NinBI para IAs externas criarem dashboards" fora de escopo lá.
- [Especificação MCP — Authorization](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization) e [Transports](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports).
- STATE.md: AD-043 (gravação inteira com versão), AD-044 (`DashboardAccessService`), AD-045 (consultas somente leitura), AD-032 (`CryptoService`), AD-135 (fontes SQL).

## Success Criteria

- [ ] Claude Desktop ou Claude Code conecta em `/mcp`, autoriza pelo navegador e lista as ferramentas.
- [ ] Um Admin cria uma conexão de banco pelo MCP e a IA lê o schema.
- [ ] Um Editor cria e altera um dashboard pelo MCP e o painel aparece certo na interface.
- [ ] Revogar o aplicativo em Configurações corta o acesso na chamada seguinte.

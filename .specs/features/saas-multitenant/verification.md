# SaaS Multitenant Verification

## Fase 1: isolamento (ORG-01 a ORG-10, MIG-01, MIG-02, MIG-05)

**Data**: 2026-12-30

| Critério | Prova |
| -------- | ----- |
| ORG-01, 03, 04, 05, 06 | `test/database/tenant-isolation.spec.ts`: as 15 tabelas, uma a uma; tabela nova sem isolamento quebra o teste |
| ORG-02, 07, 08, 09, 10 | `test/isolation/routes.spec.ts`: toda rota registrada no Express e toda ferramenta MCP; a resposta a um id de outra organização é igual à de um id inexistente, e os dados da outra organização são comparados antes e depois |
| ORG-03 (lista fechada) | `test/database/system-db.spec.ts` |
| ORG-03, 04 no PostgreSQL real | `test-int/tenant.int.spec.ts`: superusuário do compose, conexão reaproveitada, erro no meio, 40 consultas simultâneas de duas organizações |
| MIG-01, 02, 05 | `test/database/organizations-migration.spec.ts`: uma linha de cada tipo, comparada antes e depois; falha no meio desfaz tudo |
| MIG-05 (papel do banco) | `test-int/tenant.int.spec.ts`: usuário sem permissão para o papel recebe a instrução e nada é migrado |

- **Os testes pegam o defeito**: sem trocar para o papel restrito, 64 de 91 falham.
- **Atualização real**: um banco PostgreSQL 16 da versão anterior, com 4 dashboards e 8 widgets, foi migrado pela imagem compilada (`migrate-cli` duas vezes seguidas). Contagens iguais, e uma sessão aberta antes continuou valendo em todas as listas.
- **Volta por backup**: ensaiada com `pg_dump` e `pg_restore`. Restaurar por cima do banco migrado falha; recriar o banco funciona, e é o que `atualizacao.md` manda fazer.
- **Defeito que o RLS criaria, evitado**: salvar um dashboard com o id de uma aba de outra organização daria 500; responde o 400 de ids inválidos.
- **Defeito achado na revisão do PR #5 e corrigido**: uma queda do PostgreSQL com uma consulta em andamento encerrava a API inteira. `tenant.int.spec.ts` derruba a conexão no meio de uma consulta avulsa e de uma transação: só ela é rejeitada, e a seguinte funciona. O teste falha sem a correção.
- **Não verificado**: o custo de tempo por consulta em produção (três idas ao PostgreSQL em vez de uma), que depende da distância entre a API e o banco.

## Fase 1b: endereços permitidos (SEG-01, SEG-02)

**Data**: 2026-12-31

| Critério | Prova |
| -------- | ----- |
| SEG-01, regra e variável | `test/network/address-policy.spec.ts` |
| SEG-01, SEG-02 em cada saída | `test/network/outbound.spec.ts`: os drivers reais contra um servidor local que conta quem chega. PostgreSQL, MySQL, SQL Server, Neo4j (`bolt` e `neo4j`), MCP, Ollama e compatível com OpenAI |
| SEG-02, destinos indicados pelo servidor | Mesmo arquivo: tabela de rotas do Neo4j (servidor Bolt mínimo) e redirecionamento HTTP |
| SEG-02, nome no certificado | Mesmo arquivo: PostgreSQL, Neo4j e HTTPS pedem o certificado pelo nome original |
| SEG-01, ao salvar | `test/network/save-refused.spec.ts`: MCP e LLM; as conexões de banco são testadas antes de gravar |

- **Os testes pegam o defeito**: tirar a conferência do IP literal, do DNS, do Neo4j ou do HTTP faz de 3 a 12 testes falharem.
- **Achados da revisão do PR #6, corrigidos com teste**: a resolução do nome de uma instância nomeada do SQL Server ficava fora do prazo e do cancelamento; faltavam faixas de IPv6 que carregam um IPv4 (`::ffff:0:0:0/96`, Teredo).
- **Defeito anterior, corrigido junto**: com a senha do MySQL recusada, testar a conexão ou abrir um widget esperava para sempre. `test/sources/gateways/mysql-auth.spec.ts` usa o driver real contra um servidor do protocolo.
- **Não verificado**: redirecionamento de um SQL Server real (Azure) e a atualização no Coolify.

## Fase 2: organização na URL e seletor (TROCA-01 a TROCA-07, MIG-03)

**Data**: 2026-12-31

| Critério | Prova |
| -------- | ----- |
| TROCA-01, 02 | `apps/web/.../organizations.test.tsx`: inclui o carregamento da nova organização e a resposta atrasada da anterior |
| TROCA-03 | `test/organizations/organizations.spec.ts`: a mesma sessão em duas organizações ao mesmo tempo, com papéis diferentes. No navegador: duas abas |
| TROCA-04 | API: sem cabeçalho, id inválido, inexistente, alheio, desativado e pendente respondem igual. Web: página e perda da organização com ela aberta |
| TROCA-05 | API: nome, endereço repetido, limite de 3 com 5 pedidos simultâneos, limite configurável. Web: diálogo |
| TROCA-06 | API e web |
| TROCA-07 | API: o mesmo aplicativo em duas organizações vê só a de cada autorização. Web: `AuthorizePage.test.tsx` |
| MIG-03 | Web: `/`, dashboard com parâmetros e configurações; última usada; última de que a pessoa saiu |

- **Risco que a fase abriria, fechado**: um Admin redefiniria a senha de quem também está em outra organização e entraria nela. Agora é recusado (`users-manage.spec.ts`).
- **Achados da revisão do PR #7, corrigidos com teste** (`auth.spec.ts`, `users-manage.spec.ts`; todos falhavam antes):
  - um cadastro pendente entrava com a senha fixa que servia só para igualar o tempo de resposta do login. Agora conta sem senha nunca entra, a senha fictícia é sorteada, e aprovar encerra sessões anteriores;
  - aprovar um cadastro também trocava a senha de quem participa de outra organização. Aprovar e redefinir passam pela mesma conferência, e pendente só recebe senha pela aprovação;
  - um cadastro novo podia cair na organização de outra pessoa. Agora vai sempre para a da instalação;
  - quem entrou com a senha provisória, como o Admin que a escolheu, seguia dentro da conta depois que a pessoa definia a própria. Definir a senha agora encerra as outras sessões;
  - um login em andamento abria sessão depois da troca de senha. A sessão só é gravada se a senha conferida ainda é a da conta, e uma troca de senha não sobrescreve outra que terminou antes.
- **No navegador**, com a API compilada e PostgreSQL 16: endereço antigo, criação, duas abas em organizações diferentes, menu recolhido, autorização de aplicativo e 390 px. Nenhum erro no console.
- **Testes instáveis do web, causa achada**: um pedido que um teste não esperava era atendido pelos handlers do seguinte (`USR-03`, `CONN-04`, `USR-06`). Com 40 ms de atraso nos pedidos, `USR-03` falhava sempre; agora cada teste espera os próprios pedidos chegarem (`src/test/pending-requests.ts`) e passa com o mesmo atraso.

## Fase 3: conta, e-mail e convites (CONTA-01 a CONTA-09, MEMB-01 a MEMB-06, MIG-04, SEG-06)

**Data**: 2026-12-31

| Critério | Prova |
| -------- | ----- |
| CONTA-01 a CONTA-06, 09 | API: `test/accounts/signup.spec.ts`. Web: `account-pages.test.tsx` |
| CONTA-07 | API: `test/accounts/password-reset.spec.ts` e `test/mcp-server/endpoint.spec.ts` (aplicativos). Web: `account-pages.test.tsx` |
| CONTA-08 | `test/mail/smtp-mailer.spec.ts`: servidor SMTP que recusa o destinatário repetindo o endereço; o log não o mostra inteiro nem o link |
| MEMB-01 a MEMB-03 | API: `test/accounts/invitations.spec.ts`. Web: `InvitationPage.test.tsx`, `invitations.test.tsx` |
| MEMB-04, 05 | `test/users/users-status.spec.ts`, `users-manage.spec.ts` |
| MEMB-06 | As rotas que definiam a senha de outra pessoa respondem 404, e o papel restrito do banco não altera `users` (`tenant-isolation.spec.ts`) |
| MIG-04 | `test/database/accounts-migration.spec.ts`; e um banco real de antes das organizações, com um cadastro pendente, migrado direto até aqui |
| SEG-06 | `test/config/env.spec.ts`; na API compilada, sem as variáveis, nada foi migrado |

- **Envios simultâneos no PostgreSQL real** (`test-int/accounts.int.spec.ts`): cinco usos do mesmo link criam uma conta; três convites ao mesmo e-mail viram um.
- **Autorização de aplicativo durante a troca da senha**, pendência da fase 2: em 5 trocas com 40 autorizações espalhadas em cada uma, nenhuma ficou valendo. Sem a proteção o teste falha.
- **Defeito achado e corrigido**: quem atualizasse direto de uma versão sem cadastro pendente teria a migração recusada pelo PostgreSQL ("New enum values must be committed").
- **Achados da revisão do PR #8, corrigidos com teste**:
  - trocar a senha dentro do app não invalidava os links de redefinição já enviados;
  - pedidos de conta com o e-mail de alguém consumiam o limite do "Esqueci minha senha" dele. Os contadores agora são separados;
  - links diferentes da mesma pessoa, usados juntos, davam impasse no PostgreSQL e 500 (`accounts.int.spec.ts`, 10 rodadas com 3 links);
  - uma consulta que falhava ia ao log com os valores, como o e-mail (`test/common/error-log.spec.ts`). Vale também para IA, assistente e MCP.
- **No navegador**, com a API compilada, PostgreSQL 16 e um servidor SMTP local: cadastro do operador com o cadastro fechado, link reaberto, convite de conta nova e de conta existente, senha esquecida, convite com a conta errada, estranho sem e-mail, 390 px. Nenhum token apareceu no log da API.
- **Não verificado**: envio por um provedor real (Gmail), entrega fora do spam e a atualização no Coolify.

## Fase 4: limites por organização (SEG-03 a SEG-05)

**Data**: 2026-12-31

| Critério | Prova |
| -------- | ----- |
| SEG-03 | `test/limits/query-slots.spec.ts` (fila, 30 s, cancelamento, uma organização não atrasa a outra), `organization-limits.spec.ts` (resposta a quem consulta), `test/mcp/table.spec.ts` |
| SEG-04 | `test/limits/organization-limits.spec.ts`; no PostgreSQL real, seis pedidos simultâneos (`test-int/accounts.int.spec.ts`). Web: `invitations.test.tsx` |
| SEG-05 | `organization-limits.spec.ts`, `shares.spec.ts`, `query.service.spec.ts`, `llm-client.spec.ts`, `assistant.service.spec.ts` |

- **A trava é necessária**: sem ela, o teste no PostgreSQL real deixa passar um convite além do limite.
- **No navegador**, com a API compilada e limites baixos: recusa de convite e de dashboard com o motivo na janela, contagem na aba Membros e 390 px sem rolagem lateral.
- **Não verificado**: carga real com muitas organizações e a atualização no Coolify.
- **Achados da revisão do PR #9, corrigidos**:
  - sair da página ou trocar o filtro deixava a consulta na fila e ocupando vaga (`organization-limits.spec.ts`, por HTTP; `test/mcp/table.spec.ts`);
  - reativar a mesma pessoa duas vezes ao mesmo tempo, na última vaga, recusava a segunda (`accounts.int.spec.ts`);
  - reenviar um convite decidia se ele venceu antes de travar a contagem. Agora trava primeiro; a corrida é rara e não tem teste próprio.

## Fase 5a: subdomínios (SUB-01 a SUB-06)

**Data**: 2026-12-31

| Critério | Prova |
| -------- | ----- |
| SUB-01 | `packages/contracts/src/tenant-url.spec.ts`. Web: `subdomains.test.tsx` |
| SUB-02 | API: `test/organizations/subdomains.spec.ts`. Web: `subdomains.test.tsx`, `shared-storage.test.ts` |
| SUB-03 | Web: `subdomains.test.tsx` |
| SUB-04, 06 | API: `subdomains.spec.ts` |
| SUB-05 | `test/config/env.spec.ts`, `subdomains.spec.ts` (desligado); os testes anteriores do web seguem em `/o/<slug>` |

- **No navegador**, com a API compilada, PostgreSQL 16 e hosts `*.bi.teste`: login no endereço principal, organização nova chamada "Admin", tema mantido entre subdomínios, link antigo, recarregar, subdomínio alheio e sair valendo em todos.
- **Não verificado**: o proxy do Coolify, o certificado curinga e o DNS.
- **Falha do CI na `main` após o PR #9**: o teste MIG-05 derrubava o banco temporário antes de a conexão fechar, e o erro sem dono reprovava a execução. Era do teste, não do produto.
- **Achados da revisão do PR #10, corrigidos com teste**:
  - desligar os subdomínios deixava o tema e a última organização presos no cookie;
  - desligar podia reabrir uma sessão antiga de que a pessoa já tinha saído;
  - ligar perdia o tema já escolhido;
  - `/o/<slug>` com o slug escapado na URL não saía do lugar.

## Fase 5b: operação (PLAT-01 a PLAT-06, CONF-01 a CONF-03)

**Data**: 2027-01-01

| Critério | Prova |
| -------- | ----- |
| PLAT-01 a PLAT-06 | API: `test/platform/platform.spec.ts`; no PostgreSQL real, quatro pedidos simultâneos do mesmo endereço (`test-int/platform.int.spec.ts`). Web: `platform.test.tsx`, `organization-settings.test.tsx`, `organizations.test.tsx` |
| CONF-01, CONF-02 | API: `platform.spec.ts`. Web: `organization-settings.test.tsx` |
| CONF-03 | `platform.spec.ts` procura linhas da organização em toda tabela que tem `organization_id`; `test-int/platform.int.spec.ts` no PostgreSQL real |
| SUB-06 (slugs que já existiam) | `test/database/platform-migration.spec.ts` |

- **Defeito achado e corrigido**: apagar uma organização com dashboard compartilhado era recusado pelo banco.
- **No navegador**, com a API compilada, PostgreSQL 16, SMTP local e hosts `*.bi.teste`: criar o tenant, aceitar o convite pelo e-mail, entrar no subdomínio, suspender, reativar, pedir e cancelar a exclusão, 390 px sem rolagem lateral da página.
- **Não verificado**: a atualização no Coolify e a exclusão depois de 7 dias reais (testada com o relógio adiantado).
- **Achados da revisão do PR #11, corrigidos com teste**: o operador com a própria organização suspensa não tinha caminho até o painel; e o convite de uma organização fechada ainda criava conta.

# SaaS Multitenant Design

**Spec**: `.specs/features/saas-multitenant/spec.md`
**Status**: Approved (2026-12-30), só SaaS
**Mockup**: `.specs/features/saas-multitenant/mockup.html` (criar conta, confirmação, convite, seletor, membros, organização e operador)

## Modelo de dados

| Tabela | Mudança |
| ------ | ------- |
| `organizations` (nova) | `id`, `name`, `slug` único, `created_at`. A fase 5 acrescenta `status` (`ACTIVE`, `SUSPENDED`, `DELETING`) e `delete_after`, junto do que os usa |
| `memberships` (nova) | Chave `(organization_id, user_id)`; recebe `role` e `status`, que saem de `users` |
| `invitations` (nova) | `organization_id`, `email`, `role`, `token_hash`, `invited_by`, `expires_at`. Único por organização e e-mail. Aceitar ou cancelar apaga a linha |
| `signup_requests` (nova) | Cadastro ainda não confirmado: `name`, `email`, `organization_name`, `token_hash`, `expires_at`. Confirmar apaga a linha e os outros pedidos do mesmo e-mail. Não guarda senha: a conta só nasce quando a pessoa a define, depois do link |
| `password_resets` (nova) | `user_id`, `token_hash`, `expires_at`. Usar apaga todos os da pessoa |
| `users` | Fica com a identidade: nome, e-mail, senha, `must_change_password`. Toda conta já nasce confirmada |
| `connections`, `mcp_connections`, `dashboards`, `teams`, `oauth_grants` | Ganham `organization_id not null` |
| `llm_settings` | A chave passa de `id = 1` para `organization_id` |
| `sidebar_layouts` | A chave passa a `(organization_id, user_id)` |
| `dashboard_tabs`, `widgets`, `dashboard_shares`, `team_members`, `connection_schemas`, `schema_example_opt_outs`, `assistant_messages` | Também ganham `organization_id`, para o RLS não depender de junção |
| `sessions`, `login_throttle`, `oauth_clients`, `oauth_codes`, `oauth_tokens` | Não mudam: são da pessoa ou do aplicativo |

- Índices únicos de nome passam a `(organization_id, lower(name))`.
- As referências entre tabelas da organização viram chaves compostas, como `(connection_id, organization_id) → connections (id, organization_id)`. É isso que cumpre ORG-05.
- Tokens guardam só o SHA-256, como as sessões (AD-027).

## Isolamento em duas camadas

1. **Código.** A requisição abre um escopo sem organização (`tenant-context.ts`). Na fase 1, o `SessionGuard` põe nele a participação ativa mais antiga da pessoa e preenche `SessionUser.organizationId` e `role`; no MCP, vale a organização do grant. Na fase 2, o `OrganizationGuard` entra entre o `SessionGuard` e o `PermissionGuard` para ler a organização da requisição. Como `role` continua no mesmo lugar, `can()` e a matriz de papéis não mudam.
2. **Banco (RLS).** O `DB` que todo serviço já injeta passa a ser um `TenantPool`: cada consulta avulsa e cada transação roda com `SET LOCAL ROLE ninbi_app` e `app.organization_id`, tirados do escopo. Nenhum serviço informa a organização, então nenhum pode esquecê-la; o padrão da coluna `organization_id` também vem da variável. O desenho anterior, `TenantDb.run(organizationId, …)`, exigia mudar cerca de 160 acessos e deixava cada um deles sujeito a esquecimento.

A política de cada tabela é:

```sql
organization_id = nullif(current_setting('app.organization_id', true), '')::uuid
```

O `nullif` é obrigatório: depois de um `SET LOCAL`, a variável volta como texto vazio na mesma conexão, e o cast de `''` para `uuid` dá erro em vez de zero linhas (ORG-04). O teste precisa reutilizar a conexão.

**Custo.** Uma consulta avulsa passa de uma para três idas ao PostgreSQL do NinBI (abrir, consultar, fechar). As consultas ao banco do cliente não mudam.

**O papel `ninbi_app` é obrigatório.** No `docker-compose` a API conecta com o usuário que o PostgreSQL cria como superusuário, e superusuário ignora RLS. Testado com um protótipo de duas organizações no PGlite 0.5.16, o dos testes rápidos (PostgreSQL 18). Repetido no PostgreSQL 16 real, com superusuário e com usuário comum; o CI repete no 17 do compose:

| Situação | Resultado |
| -------- | --------- |
| Superusuário, sem trocar de papel | Viu as linhas das duas organizações |
| `ninbi_app` com organização definida | Viu só as da própria |
| `ninbi_app` sem organização | Zero linhas |
| Inserir linha em outra organização | Recusado pelo RLS |
| Dashboard da A com conexão da B | Recusado pela chave composta |

A troca de papel dentro da transação mantém uma conexão só e não exige mudar o `DATABASE_URL`. O papel é criado antes das migrações, a cada partida, porque papéis são do servidor e não vêm no `pg_dump` do banco. Se o usuário do banco não puder criá-lo nem assumi-lo, a partida para com uma mensagem que diz o que fazer, sem ter migrado nada.

**A transação não pode ficar aberta durante consulta ao banco do cliente ou chamada ao LLM**: são até 30 s ou mais, e o pool do NinBI se esgotaria. Como cada consulta avulsa abre e fecha a própria, isso só pode acontecer dentro de um `db.transaction`.

Rodam sem organização, por um acesso separado e com lista fechada: login, sessão, cadastro, resolução do token OAuth, aceite de convite, limpeza periódica, retomada da leitura de schemas e a página do operador. O acesso separado é o `SYSTEM_DB`, e um teste de arquitetura (`system-db.spec.ts`) impede injetá-lo fora dessa lista. Sessões, tokens e códigos OAuth nem têm permissão para o `ninbi_app`.

## Organização na requisição

- Web: `/o/:slug/...`. O `apiFetch` envia `X-NinBI-Organization: <id>`.
- API: rotas da organização exigem o cabeçalho; ausente ou inválido responde 404 `ORGANIZATION_NOT_FOUND`. Nada é guardado na sessão, por isso duas abas não interferem (TROCA-03).
- MCP: a organização vem do grant, nunca do cliente.
- Cada organização aberta tem um `QueryClient` próprio, criado e descartado pelo `OrganizationScope`, que também remonta a tela inteira (TROCA-02). Incluir a organização nas chaves dependeria de lembrar disso em cada consulta.
- Rotas da pessoa, e não de uma organização, levam `@AccountRoute()`: sessão, senha, criar organização e autorizar aplicativo. Sem o decorator, a rota exige o cabeçalho.
- Um Admin não redefine a senha de quem também participa de outra organização: com ela, entraria lá. Até o "Esqueci minha senha" da fase 3, essa pessoa não tem como recuperar uma senha esquecida.
- O `voltar` do login (AD-036) continua valendo com o caminho novo.

## Migração

Em uma transação: cria as tabelas, a organização e os membros; adiciona as colunas como nulas, preenche, torna obrigatórias; troca chaves e índices; liga o RLS. `users.role` e `users.status` saem na mesma migração.

**Voltar de versão é por backup.** A imagem antiga grava conexões, dashboards e equipes sem `organization_id`, e leria papéis desatualizados: quem foi rebaixado ou desativado recuperaria o acesso. O backup antes de migrar entra nas instruções de atualização da fase 1.

Grants existentes recebem a única organização. Instalação nova, sem usuários, não ganha organização na migração: ela nasce no primeiro acesso (fases 1 e 2) ou no cadastro (da fase 3 em diante). Com o cadastro fechado, a primeira conta é a do operador, por `NINBI_PLATFORM_ADMINS` (CONTA-09), que passa a valer já na fase 3.

## Saída para a rede (SEG-01, SEG-02)

`apps/api/src/network/` guarda a regra (`AddressPolicy`) e os encaixes. A conferência fica na resolução de nome que o próprio socket usa, então o endereço conferido é o conectado, e o driver continua vendo o nome original (o certificado é validado por ele).

| Destino | Encaixe |
| ------- | ------- |
| PostgreSQL, MySQL | `stream` do driver: um socket que só conecta em endereço permitido |
| SQL Server | `connector` do driver, que vale também para o redirecionamento do servidor; na instância nomeada, o endereço é conferido e fixado antes da pergunta por UDP |
| LLM com URL própria (Ollama, compatível com OpenAI) e servidor MCP | `fetch` do `undici` com a conferência na abertura do socket, inclusive a cada redirecionamento |
| Neo4j | Ponto único do driver que abre conexões, inclusive as da tabela de rotas do `neo4j://`. É interno do driver: se uma versão nova o tirar, toda conexão Neo4j falha, em vez de sair sem conferência, e os testes acusam |

OpenAI, Anthropic e Google têm endereço fixo e não passam pela regra.

Exceção: `NINBI_ALLOWED_PRIVATE_HOSTS` (nomes e redes CIDR, definida pelo operador) libera destinos privados. Serve ao desenvolvimento, aos testes de integração e aos bancos internos que a instalação atual já usa. **Antes da fase 1b, listar as conexões existentes com endereço privado e liberá-las, ou elas param.**

## Riscos e o que verificar antes de codar

- **Conta criada com e-mail alheio (até a fase 3).** Um Admin pode criar conta com o e-mail de quem ainda não tem uma e definir ele mesmo a senha definitiva: a conta fica dele. Só o convite por e-mail resolve; por isso a instalação não deve ser aberta ao público antes da fase 3.
- **Liberados valem para todos.** `NINBI_ALLOWED_PRIVATE_HOSTS` é da instalação: qualquer organização pode tentar conectar nos hosts liberados (ainda precisa da senha do banco). Antes de abrir o cadastro ao público, tirar da lista o que não deve ser tentado por estranhos ou expor esses bancos por endereço público com TLS.
- **Segunda barreira na hospedagem.** Além do código, bloquear no servidor (Coolify) a saída do container da API para a rede interna, exceto o PostgreSQL dela. Fica a cargo do operador.
- **Desativar um membro.** Desde a fase 2, vale só na organização: a sessão da pessoa continua, e ela perde o acesso e os aplicativos dali (MEMB-04).
- **Excluir a organização (fase 5).** `dashboards → connections` e `widgets → mcp_connections` são `restrict`; apagar a organização em cascata pode esbarrar neles. Apagar os dashboards antes.
- **Chave única de cifra.** `NINBI_ENCRYPTION_KEY` protege os segredos de todas as organizações. Chave por organização fica para depois.
- **Um processo só.** O limite de consultas simultâneas fica em memória e vale para uma instância. Com mais de uma, vai para o banco.
- **Tiles do mapa.** O servidor público do OpenStreetMap tem política de uso; conferir se ela comporta um SaaS ou configurar outro em `NINBI_MAP_TILE_URL`.
- **LGPD e AGPL.** Termos de uso, política de privacidade e o efeito da licença sobre o serviço precisam de revisão jurídica antes de abrir ao público.

## Configuração nova

`NINBI_SIGNUP_ENABLED`, `NINBI_ALLOWED_PRIVATE_HOSTS`, `NINBI_SMTP_URL`, `NINBI_MAIL_FROM`, `NINBI_PLATFORM_ADMINS`, `NINBI_ORG_MAX_MEMBERS`, `NINBI_ORG_MAX_CONNECTIONS`, `NINBI_ORG_MAX_DASHBOARDS`, `NINBI_ORG_MAX_CONCURRENT_QUERIES`, `NINBI_USER_MAX_ORGS`. O envio de e-mail pede uma dependência nova (`nodemailer`).

`NINBI_MAIL_FROM=norep-ninbi@gmail.com` entra só no `.env.example`, nunca como padrão no código: a conta ainda não existe e, até ser criada, o endereço pode ser de outra pessoa. Com Gmail, o SMTP exige a conta criada, verificação em duas etapas e uma senha de app, e há limite diário de envio. Antes de abrir ao público, vale trocar por um domínio próprio, para os e-mails não caírem no spam.

## Conta e e-mail (fase 3)

- **Resposta antes do trabalho.** Pedir conta ou link de senha responde 204 e só depois consulta o banco e envia o e-mail. Nem o tempo nem a falha do SMTP dizem se o e-mail tem conta.
- **Token no fragmento.** Os links são `/cadastro/senha#…`, `/nova-senha#…` e `/convite#…`: o que vem depois do `#` não chega ao servidor nem aos logs. A tela manda o token no corpo.
- **Link gasto dentro da transação.** O uso é o `DELETE … RETURNING` da linha; de dois envios simultâneos, só um cria a conta.
- **Texto de terceiros só no convite.** Os e-mails de cadastro e senha não levam nome nem organização, porque qualquer um digita qualquer endereço.
- **Limites além da spec**: 5 e-mails de cadastro e 5 de senha por hora para o mesmo endereço, sem aviso a quem pede, e 30 convites por hora por organização. Ficam em memória, por processo.
- **Cadastro fechado por padrão.** Sem `NINBI_SIGNUP_ENABLED`, vale `false`. O `docker-compose.yml` local usa `true`, com uma caixa de e-mail de teste.
- **MCP ligado em toda instalação**, porque `NINBI_PUBLIC_URL` passou a ser obrigatória. Um aplicativo continua precisando da autorização de cada pessoa.
- **Autorizar um aplicativo durante a troca da senha.** A autorização trava a conta e confere a sessão na mesma transação; a troca de senha encerra sessões e aplicativos na dela. Qualquer que termine antes, nenhuma autorização sobrevive.

## Relação com as outras specs

`menu-dashboards` grava em `sidebar_layouts`, cuja chave muda aqui, e o seletor de organização entra no menu novo. Ordem sugerida: `estilo-abas`, `menu-dashboards`, `saas-multitenant`.

## Testes

- PGlite: RLS, chaves compostas e migração com dados.
- `test-int` com PostgreSQL real: o mesmo isolamento, com o usuário do compose.
- ORG-10: a lista de rotas é tirada do próprio Nest, para uma rota nova sem caso de teste quebrar o build.

## Limites (fase 4)

- **Onde a conta é feita**: `OrganizationLimits` conta e grava na mesma transação, com `pg_advisory_xact_lock` por organização e recurso. Sem a trava, dois pedidos simultâneos passariam juntos.
- **Membros contam os convites válidos.** Assim, quem recebe um convite encontra o lugar guardado. Membro desativado e convite vencido não contam. Reativar e reenviar um convite vencido precisam de lugar.
- **Conexões somam bancos e servidores MCP**, porque os dois abrem consultas a partir do servidor.
- **Consulta abandonada devolve a vaga**: toda rota que consulta uma fonte recebe `@ClientSignal()`, que aborta quando a pessoa sai da página ou troca o filtro, e o repassa até o banco ou o servidor MCP.
- **Diminuir um limite não mexe no que existe**: só impede criar mais.
- **Consultas simultâneas**: `QuerySlots` conta as consultas de widgets, editor, filtros, IA e ferramentas MCP, por organização, em memória. A espera é por ordem de chegada, e o prazo da consulta só começa quando ela ganha a vaga. Leitura do schema e teste de conexão não contam: já têm limite próprio.
- **Sem vaga** responde 429, com a mensagem também para quem só vê o dashboard, e a IA para em vez de tentar corrigir a consulta.
- **Log**: consulta, compartilhamento, equipe, schema, IA, assistente e ferramenta MCP trazem `org=<id>`.

## Subdomínios (fase 5a)

- **Sessão**: cookie `ninbi_shared_session`, com `Domain` do endereço principal. O nome é outro porque o cookie antigo, sem `Domain`, chegaria junto com o novo no endereço principal. Todos os subdomínios precisam ser servidos só pelo NinBI: qualquer outro sistema em um deles receberia a sessão.
- **Organização**: o web tira o slug do host e continua mandando o id no cabeçalho; a API confere se o id é o da organização do host (SUB-04).
- **O que o web sabe**: `siteUrl` vem na sessão, só com subdomínios ligados. Sem sessão, o login abre no próprio host.
- **Preferências**: tema e última organização vão também em cookies do endereço principal, porque o `localStorage` é de cada subdomínio.
- **Endereço principal**: links dos e-mails, OAuth e MCP não mudam.

## Operação (fase 5b)

- **Colunas**: `organizations.suspended_at` e `delete_after`. Com uma delas, `memberIn` responde 403 `ORGANIZATION_BLOCKED`, e o MCP confere o mesmo antes de cada chamada. Autorizações e sessões ficam, para a reativação devolver tudo como estava.
- **A sessão traz o motivo** (`organizations[].blocked`): a tela mostra a página de suspensa ou em exclusão, e um 403 desses faz o web reler a sessão.
- **Painel**: `PlatformAdminGuard` responde 404 a quem não está em `NINBI_PLATFORM_ADMINS` e, com subdomínios, fora de `admin.`. `PlatformService` lê todas as organizações, mas só devolve contagens.
- **Primeiro Admin**: convite comum, com papel de Admin. O operador só convida enquanto a organização não tem ninguém; sem essa regra, ele poderia se convidar para dentro de um cliente.
- **Exclusão**: a limpeza de hora em hora apaga as que passaram de 7 dias, uma transação por organização. Os dashboards saem antes, porque os compartilhamentos e os donos deles seguram os membros.
- **Endereços reservados**: a migração põe um número nos slugs que já existiam.

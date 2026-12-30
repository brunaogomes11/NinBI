# SaaS Multitenant Design

**Spec**: `.specs/features/saas-multitenant/spec.md`
**Status**: Approved (2026-12-30), só SaaS
**Mockup**: `.specs/features/saas-multitenant/mockup.html` (criar conta, confirmação, convite, seletor, membros, organização e operador)

## Modelo de dados

| Tabela | Mudança |
| ------ | ------- |
| `organizations` (nova) | `id`, `name`, `slug` único, `status` (`ACTIVE`, `SUSPENDED`, `DELETING`), `delete_after`, `created_at` |
| `memberships` (nova) | Chave `(organization_id, user_id)`; recebe `role` e `status`, que saem de `users` |
| `invitations` (nova) | `organization_id`, `email`, `role`, `token_hash`, `expires_at`, `accepted_at` |
| `signup_requests` (nova) | Cadastro ainda não confirmado: `name`, `email`, `organization_name`, `token_hash`, `expires_at`, `used_at`. Não guarda senha: a conta só nasce quando a pessoa a define, depois do link |
| `password_resets` (nova) | `user_id`, `token_hash`, `expires_at`, `used_at` |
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

1. **Código.** O `OrganizationGuard` roda entre o `SessionGuard` e o `PermissionGuard`: lê a organização da requisição, confere a participação e preenche `SessionUser.organizationId` e `role`. Como `role` continua no mesmo lugar, `can()` e a matriz de papéis não mudam.
2. **Banco (RLS).** Todo acesso às tabelas da organização passa por `TenantDb.run(organizationId, (tx) => …)`, que abre uma transação e define `SET LOCAL ROLE ninbi_app` e `app.organization_id`.

A política de cada tabela é:

```sql
organization_id = nullif(current_setting('app.organization_id', true), '')::uuid
```

O `nullif` é obrigatório: depois de um `SET LOCAL`, a variável volta como texto vazio na mesma conexão, e o cast de `''` para `uuid` dá erro em vez de zero linhas (ORG-04). O teste precisa reutilizar a conexão.

**O papel `ninbi_app` é obrigatório.** No `docker-compose` a API conecta com o usuário que o PostgreSQL cria como superusuário, e superusuário ignora RLS. Testado com um protótipo de duas organizações no PGlite 0.5.16, o dos testes rápidos (PostgreSQL 18). Falta repetir no PostgreSQL 17 do compose:

| Situação | Resultado |
| -------- | --------- |
| Superusuário, sem trocar de papel | Viu as linhas das duas organizações |
| `ninbi_app` com organização definida | Viu só as da própria |
| `ninbi_app` sem organização | Zero linhas |
| Inserir linha em outra organização | Recusado pelo RLS |
| Dashboard da A com conexão da B | Recusado pela chave composta |

A troca de papel dentro da transação mantém uma conexão só e não exige mudar o `DATABASE_URL`. Se o usuário do banco não puder criar papéis, a migração precisa falhar com uma mensagem que diga isso.

**A transação não pode ficar aberta durante consulta ao banco do cliente ou chamada ao LLM**: são até 30 s ou mais, e o pool do NinBI se esgotaria. O padrão é ler, fechar, chamar o externo e abrir outra para gravar.

Rodam sem organização, por um acesso separado e com lista fechada: login, sessão, cadastro, resolução do token OAuth, aceite de convite, limpeza periódica, retomada da leitura de schemas e a página do operador. Um teste de arquitetura impede injetar o acesso direto fora dessa lista.

## Organização na requisição

- Web: `/o/:slug/...`. O `apiFetch` envia `X-NinBI-Organization: <id>`.
- API: rotas da organização exigem o cabeçalho; ausente ou inválido responde 404 `ORGANIZATION_NOT_FOUND`. Nada é guardado na sessão, por isso duas abas não interferem (TROCA-03).
- MCP: a organização vem do grant, nunca do cliente.
- As chaves do TanStack Query incluem a organização, e trocar limpa o cache (TROCA-02).
- O `voltar` do login (AD-036) continua valendo com o caminho novo.

## Migração

Em uma transação: cria as tabelas, a organização e os membros; adiciona as colunas como nulas, preenche, torna obrigatórias; troca chaves e índices; liga o RLS. `users.role` e `users.status` saem na mesma migração.

**Voltar de versão é por backup.** A imagem antiga grava conexões, dashboards e equipes sem `organization_id`, e leria papéis desatualizados: quem foi rebaixado ou desativado recuperaria o acesso. O backup antes de migrar entra nas instruções de atualização da fase 1.

Grants existentes recebem a única organização. Instalação nova, sem usuários, não ganha organização na migração: ela nasce no primeiro acesso (fases 1 e 2) ou no cadastro (da fase 3 em diante). Com o cadastro fechado, a primeira conta é a do operador, por `NINBI_PLATFORM_ADMINS` (CONTA-09), que passa a valer já na fase 3.

## Saída para a rede (SEG-01, SEG-02)

`isBlockedAddress` sai de `oauth/cimd-fetcher.ts` para um módulo comum e passa a valer para:

| Destino | Como fixar o endereço verificado |
| ------- | -------------------------------- |
| PostgreSQL, MySQL, SQL Server | Conectar ao IP verificado e manter o nome original na validação do certificado |
| LLM com URL própria (Ollama, compatível com OpenAI) e servidor MCP | `fetch` com a resolução de nome controlada |
| Neo4j | Ver riscos |

Exceção: `NINBI_ALLOWED_PRIVATE_HOSTS` (nomes e redes CIDR, definida pelo operador) libera destinos privados. Serve ao desenvolvimento, aos testes de integração e aos bancos internos que a instalação atual já usa. **Antes da fase 1b, listar as conexões existentes com endereço privado e liberá-las, ou elas param.**

## Riscos e o que verificar antes de codar

- **Neo4j com roteamento.** Em `neo4j://`, o servidor devolve outros endereços para o driver usar, que podem ser internos. Verificar se o driver permite filtrá-los; se não, aceitar só `bolt`, conferindo antes se o Aura funciona assim.
- **Segunda barreira na hospedagem.** Além do código, bloquear no servidor (Coolify) a saída do container da API para a rede interna, exceto o PostgreSQL dela. Fica a cargo do operador.
- **Volume da fase 1.** São cerca de 160 acessos ao banco em 28 arquivos da API, e a maioria muda. É a fase mais arriscada, por isso vai sozinha e sem mudança visível.
- **Chave única de cifra.** `NINBI_ENCRYPTION_KEY` protege os segredos de todas as organizações. Chave por organização fica para depois.
- **Um processo só.** O limite de consultas simultâneas fica em memória e vale para uma instância. Com mais de uma, vai para o banco.
- **Tiles do mapa.** O servidor público do OpenStreetMap tem política de uso; conferir se ela comporta um SaaS ou configurar outro em `NINBI_MAP_TILE_URL`.
- **LGPD e AGPL.** Termos de uso, política de privacidade e o efeito da licença sobre o serviço precisam de revisão jurídica antes de abrir ao público.

## Configuração nova

`NINBI_SIGNUP_ENABLED`, `NINBI_ALLOWED_PRIVATE_HOSTS`, `NINBI_SMTP_URL`, `NINBI_MAIL_FROM`, `NINBI_PLATFORM_ADMINS`, `NINBI_ORG_MAX_MEMBERS`, `NINBI_ORG_MAX_CONNECTIONS`, `NINBI_ORG_MAX_DASHBOARDS`, `NINBI_ORG_MAX_CONCURRENT_QUERIES`, `NINBI_USER_MAX_ORGS`. O envio de e-mail pede uma dependência nova (`nodemailer`).

`NINBI_MAIL_FROM=norep-ninbi@gmail.com` entra só no `.env.example`, nunca como padrão no código: a conta ainda não existe e, até ser criada, o endereço pode ser de outra pessoa. Com Gmail, o SMTP exige a conta criada, verificação em duas etapas e uma senha de app, e há limite diário de envio. Antes de abrir ao público, vale trocar por um domínio próprio, para os e-mails não caírem no spam.

## Relação com as outras specs

`menu-dashboards` grava em `sidebar_layouts`, cuja chave muda aqui, e o seletor de organização entra no menu novo. Ordem sugerida: `estilo-abas`, `menu-dashboards`, `saas-multitenant`.

## Testes

- PGlite: RLS, chaves compostas e migração com dados.
- `test-int` com PostgreSQL real: o mesmo isolamento, com o usuário do compose.
- ORG-10: a lista de rotas é tirada do próprio Nest, para uma rota nova sem caso de teste quebrar o build.

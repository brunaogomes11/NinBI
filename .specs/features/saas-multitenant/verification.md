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

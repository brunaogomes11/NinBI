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

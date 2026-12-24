# MCP Server Context

**Gathered** — 2026-12-21

**Spec** — [MCP Server Specification](spec.md)

**Status** — Spec em rascunho, aguardando aprovação.

## Feature Boundary

O NinBI passa a ser também um servidor MCP: uma IA externa (Claude Desktop, Claude Code, Cursor e outros clientes MCP) cadastra e lê conexões de banco e cria e altera dashboards em nome de um usuário do NinBI, com as mesmas permissões que esse usuário tem na interface. É a "segunda capacidade" que a spec [mcp-client](../mcp-client/spec.md) deixou fora de escopo.

## Implementation Decisions

### Pedido

- Usuário — "vamos criar um mcp para: criação de dashboards, conexao de bancos, atualização de dashboards..."

### Autenticação

- Usuário — escolheu "OAuth 2.1" entre token pessoal, OAuth 2.1 e "token pessoal agora, OAuth depois".
- Interpretação registrada — o próprio NinBI é o servidor de autorização: o cliente MCP abre o navegador, o usuário entra com o login do NinBI e autoriza o aplicativo. O token emitido age como aquele usuário, com o papel dele.

### Transporte

- Usuário — "HTTP em /mcp na API". Streamable HTTP dentro da API NestJS, no mesmo deploy; o cliente aponta para `https://<ninbi>/mcp`.

### Ferramentas da primeira versão

- Usuário — marcou "Conexões" e "Dashboards"; não marcou "Executar consultas" nem "Assistente do NinBI".
- Interpretação registrada — conexões: listar, criar, testar e ler o schema; dashboards: listar, criar, ler e alterar abas, widgets, filtros e intervalo de atualização.

### Senhas de banco

- Usuário — "Permitir com aviso". A ferramenta de criar conexão aceita a senha; a descrição da ferramenta avisa que ela passa pelo cliente MCP. A senha é cifrada como hoje e nunca é devolvida.

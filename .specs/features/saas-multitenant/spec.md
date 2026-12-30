# SaaS Multitenant Specification

**Approved**: 2026-12-30 - user: "Aprovo as três specs, só saas." (vale a opção recomendada nos demais itens; respostas anteriores: "Sim, uma pessoa pode ser dona de mais de uma organização."; cobrança "Não."; "Qualquer pessoa, iremos configurar o email smtp")

## Problem Statement

Pedido do usuário: "Vamos transformar em saas multitenant." Hoje uma instalação do NinBI atende uma empresa só: todos os usuários, conexões, equipes e a configuração do LLM são da instalação, e um Admin enxerga tudo. Para atender vários clientes no mesmo servidor, cada um precisa criar a própria conta, conectar os próprios bancos e nunca ver nada de outro.

## Já existe (aproveitar)

- Papéis Admin, Editor e Visualizador, com matriz única em `roles.ts`.
- Dashboards privados com compartilhamento, decididos em um só lugar (`DashboardAccessService`).
- Senhas de banco e chave do LLM cifradas; sessão revogável.
- Bloqueio de endereços privados (`isBlockedAddress`), usado hoje só nos metadados de clientes OAuth.

## Conflito com decisões ativas

| Decisão | Hoje | Passa a ser |
| ------- | ---- | ----------- |
| AD-001 | Instalação única, self-hosted | SaaS com várias organizações; o modo self-hosted deixa de existir |
| AD-006, AD-080 | Um LLM por instalação, em linha única | Um LLM por organização |
| AD-014, AD-015 | "Todos da instalação"; o Admin vê tudo na instalação | "Todos da organização"; o Admin vê tudo **na organização dele** |
| AD-036 | `/dashboards/<id>`, `/configuracoes/<aba>` | `/o/<organização>/dashboards/<id>` e assim por diante |
| AD-141 | O aplicativo MCP autorizado age pelo usuário | Age pelo usuário **em uma organização** |

As decisões novas só entram em `STATE.md` com a aprovação.

## Goals

- [ ] Uma pessoa cria conta, confirma o e-mail, conecta um banco e abre o primeiro dashboard sem ajuda do operador.
- [ ] Nenhuma rota, consulta, ferramenta MCP ou resposta da IA entrega dado de uma organização a quem não é membro dela.
- [ ] A instalação atual vira a primeira organização, sem perder nada.

## Glossário

- **Organização**: o cliente do SaaS (tenant). Dona de conexões, dashboards, equipes e LLM.
- **Membro**: um usuário dentro de uma organização, com papel e situação ali.
- **Operador**: quem mantém o serviço. Não é um papel da organização.

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| Cobrança, planos pagos, cartão, nota fiscal | O usuário decidiu deixar fora; merece spec própria depois que o isolamento estiver provado |
| Subdomínio ou domínio próprio por cliente, marca do cliente | Não foi pedido; a URL com a organização resolve |
| Login com Google, Microsoft ou SAML; segundo fator | Não foi pedido |
| Banco ou servidor dedicado por cliente | Um banco só, com isolamento por linha |
| Mover ou copiar dashboards entre organizações | Não foi pedido |
| IA paga pela plataforma | Cada organização usa a própria chave (AD-006) |
| Agente para alcançar bancos em rede privada do cliente | No SaaS o banco precisa aceitar conexão pela internet |

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Self-hosted | Deixa de existir; um modo só, sem `NINBI_MODE` | Resposta do usuário: "só saas" | y |
| Pessoa em várias organizações | Sim, com um seletor | Consultor de BI atende vários clientes; mudar depois exigiria migrar contas | y - pode ser dona de mais de uma |
| Cobrança | Fora desta entrega; limites iguais para todos | Provar o isolamento antes de cobrar | y |
| Quem cria conta | Qualquer pessoa, confirmando o e-mail | É o "clientes criam conta" de `REQUISITOS.md` | y |
| Isolamento | Mesmo banco, coluna de organização e RLS do PostgreSQL como segunda barreira | Um filtro esquecido no código não vaza dados | y - aprovado com a spec |
| Organização na URL | `/o/<slug>/...`; o slug sai do nome, é único e não muda | Duas abas do navegador em organizações diferentes não se confundem | y - aprovado com a spec |
| Remetente | `norep-ninbi@gmail.com`, provisório, só como exemplo de configuração | Resposta do usuário: a conta ainda será criada | y - provisório |
| Organizações por pessoa | Pode criar até 3; ser convidada não tem limite | Freia abuso no cadastro aberto; ajustável por variável | y - aprovado com a spec |
| E-mail | SMTP por variável de ambiente, obrigatório a partir da fase 3 | Confirmação, convite e senha esquecida dependem dele; hoje o NinBI não envia e-mail | y - aprovado com a spec |
| Primeiro acesso, pedido de cadastro com aprovação e senha provisória definida pelo Admin | Saem na fase 3, trocados por cadastro, convite e "Esqueci minha senha" | Com "só saas" não têm mais uso; o Admin de um cliente tomaria a conta de alguém que também é de outro | y - consequência |
| Bancos em rede privada | O operador libera hosts em `NINBI_ALLOWED_PRIVATE_HOSTS`, vazio por padrão | A instalação atual e o ambiente de desenvolvimento podem usar bancos na rede interna, que a fase 4 bloquearia | n - criada depois da aprovação |
| Limites iniciais por organização | 25 membros, 10 conexões, 100 dashboards, 10 consultas ao mesmo tempo; ajustáveis por variável | Impede que um cliente derrube os outros | y - aprovado com a spec |
| Operador | Vê nomes, datas e contagens; nunca dashboards, consultas ou credenciais pela interface | Sigilo do cliente. Quem administra o banco de dados ainda tem acesso técnico | y - aprovado com a spec |
| Exclusão da organização | 7 dias para desistir, depois apaga tudo | Erro reversível e direito de exclusão (LGPD) | y - aprovado com a spec |

---

## User Stories

### P1: Isolamento entre organizações ⭐ MVP

**Why P1**: Sem ele não existe SaaS. É entregue primeiro, com uma organização só, sem mudança visível.

1. The system SHALL guardar a organização dona de cada conexão, conexão MCP, dashboard, equipe, sidebar, configuração de LLM, convite e aplicativo autorizado [ORG-01]
2. WHEN um membro da organização A usa, em qualquer rota, o id de um recurso da organização B THEN o sistema SHALL responder o mesmo 404 de um id inexistente e SHALL NOT alterar nada [ORG-02]
3. IF uma consulta do código não filtra por organização THEN o banco SHALL devolver zero linhas das outras organizações, e SHALL recusar gravar uma linha nelas [ORG-03]
4. IF uma operação roda sem organização definida THEN o banco SHALL devolver zero linhas das tabelas de organização [ORG-04]
5. IF um dashboard aponta para uma conexão de outra organização, ou um compartilhamento ou equipe aponta para quem não é membro, THEN o banco SHALL recusar a gravação [ORG-05]
6. The system SHALL exigir nome único de conexão e de equipe dentro da organização, e permitir o mesmo nome em organizações diferentes [ORG-06]
7. WHEN o dono busca destinatários para compartilhar THEN o sistema SHALL oferecer só membros ativos e equipes da organização, e "Todos da organização" [ORG-07]
8. WHEN o assistente ou a geração por IA é usada THEN o sistema SHALL usar o LLM, o schema e o histórico da organização atual, e nada de outra [ORG-08]
9. WHEN um Admin abre "Usuários", "Dashboards", "Conexões" ou "LLM" THEN o sistema SHALL mostrar só os da organização atual [ORG-09]
10. The system SHALL ter um teste automatizado que chama toda rota e toda ferramenta MCP com recursos de outra organização e que falha quando uma rota nova não está coberta [ORG-10]

**Independent Test**: Criar A e B com um recurso de cada tipo e, como Admin de A, chamar todas as rotas com os ids de B: todas respondem 404 e B fica intacta.

### P1: Atualizar a instalação atual ⭐ MVP

11. WHEN a migração roda em uma instalação com dados THEN o sistema SHALL criar uma organização "Minha organização" e pôr nela todos os usuários, com o mesmo papel e situação, e todos os recursos existentes [MIG-01]
12. WHEN a migração termina THEN as contagens de usuários, conexões, dashboards, widgets, equipes e compartilhamentos SHALL ser as mesmas de antes, e as sessões e aplicativos autorizados SHALL continuar valendo [MIG-02]
13. WHEN alguém abre um endereço antigo, como `/dashboards/<id>` ou `/configuracoes/<aba>`, THEN o sistema SHALL levar ao novo endereço na única organização da pessoa ou, havendo várias, na última usada [MIG-03]
14. WHEN a fase 3 é instalada THEN as contas ativas SHALL contar como confirmadas; quem ainda tem senha provisória SHALL trocá-la no próximo login, como hoje; e pedidos de cadastro pendentes SHALL virar convites vencidos, que o Admin pode reenviar [MIG-04]
15. IF a migração falha THEN o banco SHALL ficar como estava, e a API SHALL NOT iniciar [MIG-05]

**Independent Test**: Restaurar uma cópia da instalação atual, migrar, comparar as contagens e abrir um link antigo.

### P1: Criar conta e organização ⭐ MVP

16. WHEN uma pessoa envia "Criar conta" com nome, e-mail, senha e nome da organização THEN o sistema SHALL mostrar "Enviamos um link para o seu e-mail" e enviar um link válido por 24 h, de uso único [CONTA-01]
17. IF o e-mail já tem conta THEN a tela SHALL ser idêntica, e o e-mail enviado SHALL oferecer entrar ou redefinir a senha [CONTA-02]
18. WHEN a pessoa abre o link válido THEN o sistema SHALL ativar a conta, criar a organização com ela como Admin e abrir a página inicial da organização [CONTA-03]
19. IF o link venceu ou já foi usado THEN o sistema SHALL mostrar "Este link não vale mais" e oferecer enviar outro [CONTA-04]
20. IF a conta não foi confirmada THEN o login SHALL ser recusado com a mensagem de credenciais inválidas de hoje, e contas sem confirmação SHALL ser apagadas após 7 dias [CONTA-05]
21. IF um mesmo IP pede mais de 5 contas ou links em uma hora THEN o sistema SHALL responder 429 [CONTA-06]
22. WHEN alguém usa "Esqueci minha senha" THEN o sistema SHALL mostrar a mesma mensagem com ou sem conta e enviar um link válido por 1 h; trocar a senha SHALL encerrar as sessões e revogar os aplicativos do usuário (AD-148) [CONTA-07]
23. IF o envio do e-mail falha THEN o sistema SHALL registrar o erro sem o link nem o endereço completo, e a pessoa SHALL poder pedir outro envio [CONTA-08]

### P1: Convidar e gerenciar membros ⭐ MVP

24. The system SHALL chamar "Membros" a aba "Usuários"; WHEN um Admin convida um e-mail com um papel THEN o sistema SHALL enviar um link válido por 7 dias e mostrar o convite como "Pendente", com "Reenviar" e "Cancelar" [MEMB-01]
25. WHEN a pessoa convidada abre o link THEN o sistema SHALL pedir login, ou nome e senha se ela não tem conta, e SHALL torná-la membro com o papel do convite [MEMB-02]
26. IF quem está logado tem outro e-mail THEN o sistema SHALL recusar com "Este convite é para outro e-mail" [MEMB-03]
27. WHEN um Admin muda o papel ou desativa um membro THEN a mudança SHALL valer na próxima requisição e só nessa organização; desativar SHALL revogar os aplicativos dele nessa organização [MEMB-04]
28. IF a mudança deixaria a organização sem Admin ativo THEN o sistema SHALL recusar com a mensagem atual de último Admin [MEMB-05]
29. The system SHALL NOT permitir que um Admin defina a senha de outra pessoa [MEMB-06]

### P1: Trabalhar em mais de uma organização ⭐ MVP

30. The system SHALL mostrar no menu um seletor com o nome da organização atual, o papel do usuário nela, as demais organizações dele e "Nova organização", mesmo quando há uma só [TROCA-01]
31. WHEN o usuário troca de organização THEN o sistema SHALL abrir a página inicial da escolhida, sem mostrar nenhum dado da anterior, nem durante o carregamento [TROCA-02]
32. WHEN duas abas do navegador estão em organizações diferentes THEN cada ação SHALL valer só para a organização da URL daquela aba [TROCA-03]
33. IF a URL é de uma organização inexistente ou da qual o usuário não é membro ativo THEN o sistema SHALL mostrar "Organização não encontrada" nos dois casos [TROCA-04]
34. WHEN o usuário aciona "Nova organização" THEN o sistema SHALL criá-la com ele como Admin, até 3 por pessoa [TROCA-05]
35. IF o usuário não é membro ativo de nenhuma organização THEN o sistema SHALL mostrar uma página com "Nova organização" e "Sair" [TROCA-06]
36. WHEN o usuário autoriza um aplicativo MCP THEN o sistema SHALL pedir a organização, e o aplicativo SHALL alcançar só ela [TROCA-07]

### P1: Proteger o servidor compartilhado ⭐ MVP

**Why P1**: Hoje um Admin pode apontar uma conexão para qualquer host. Em um servidor compartilhado, isso alcançaria o PostgreSQL do próprio NinBI e a rede interna.

37. IF o host de uma conexão, a URL do LLM ou o endereço MCP resolve para endereço privado, de loopback, link-local ou reservado, e não está em `NINBI_ALLOWED_PRIVATE_HOSTS`, THEN o sistema SHALL recusar ao testar, ao salvar e a cada uso, com "Este endereço não é permitido" [SEG-01]
38. WHEN o sistema conecta a um host THEN SHALL usar o endereço que foi verificado, sem resolver o nome de novo, e SHALL aplicar a mesma regra a endereços que o servidor de destino indicar [SEG-02]
39. IF a organização já tem 10 consultas em andamento THEN a próxima SHALL esperar até 30 s e, sem vaga, responder "Muitas consultas ao mesmo tempo. Tente novamente." [SEG-03]
40. IF a organização atinge o limite de membros, conexões ou dashboards THEN criar outro SHALL ser recusado com o limite na mensagem; o que já existe SHALL continuar funcionando [SEG-04]
41. The system SHALL incluir o id da organização em cada linha de log de consulta, compartilhamento e IA, sem texto de consulta, dado do cliente nem segredo [SEG-05]
42. IF falta `NINBI_PUBLIC_URL` ou SMTP, ou se o endereço público é https sem cookie seguro, THEN a API SHALL NOT iniciar e SHALL dizer qual variável falta [SEG-06]

### P2: Operar o serviço

43. WHEN um operador (e-mail em `NINBI_PLATFORM_ADMINS`, com conta confirmada) abre "/plataforma" THEN o sistema SHALL listar as organizações com nome, criação, situação e número de membros, conexões e dashboards; para os demais, SHALL responder 404 [PLAT-01]
44. WHEN o operador suspende uma organização THEN os membros SHALL ver "Organização suspensa", e as consultas, a IA e o MCP dela SHALL parar na próxima requisição; reativar SHALL devolver tudo como estava [PLAT-02]
45. The system SHALL NOT dar ao operador acesso a dashboards, consultas ou conexões de uma organização da qual não é membro [PLAT-03]

### P2: Configurar e excluir a organização

46. WHEN um Admin muda o nome da organização (1 a 80 caracteres) THEN o novo nome SHALL aparecer para todos, e a URL SHALL NOT mudar [CONF-01]
47. WHEN um Admin aciona "Excluir organização" e digita o nome dela THEN o acesso SHALL ser bloqueado na hora e tudo SHALL ser apagado após 7 dias; antes disso, qualquer Admin dela SHALL poder cancelar [CONF-02]
48. WHEN a exclusão é concluída THEN conexões, dashboards, conversas, credenciais e convites SHALL sair do banco; as contas das pessoas SHALL permanecer [CONF-03]

## Entrega

Cada fase vai para produção sozinha, na ordem:

| Fase | Conteúdo | O que o usuário vê |
| ---- | -------- | ------------------ |
| 1. Isolamento | ORG, MIG-01, 02, 05 | Nada muda |
| 2. Organização na URL e seletor | TROCA, MIG-03, 04 | URL nova; seletor |
| 3. Conta, e-mail e convites | CONTA, MEMB | Cadastro aberto, convites; saem primeiro acesso e senha provisória |
| 4. Proteções | SEG | Limites e endereços recusados |
| 5. Operação | PLAT, CONF | Página do operador e exclusão |

O serviço **não pode ser aberto ao público antes da fase 4**. Até lá, a fase 3 precisa ficar atrás de `NINBI_SIGNUP_ENABLED=false`, que bloqueia só o cadastro; convites funcionam.

**Open questions:** none - respondidas na aprovação.

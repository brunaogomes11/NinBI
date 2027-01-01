# SaaS Multitenant Specification

**Approved**: 2026-12-30 - user: "Aprovo as três specs, só saas." (vale a opção recomendada nos demais itens; respostas anteriores: "Sim, uma pessoa pode ser dona de mais de uma organização."; cobrança "Não."; "Qualquer pessoa, iremos configurar o email smtp")

**Amended**: 2026-12-30 - user: "Corrigir tudo", sobre os cinco problemas achados na revisão do PR #4: proteção de rede antes da fase 2, senha só depois do link, volta por backup, primeira conta do operador e variável vazia no RLS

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
| Domínio próprio por cliente, marca do cliente | Não foi pedido. O subdomínio entrou na fase 5a, a pedido |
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
| Organização na URL | Com `NINBI_TENANT_SUBDOMAINS=true`, `<slug>.<endereço do NinBI>`; sem ela, `/o/<slug>/...`. O slug sai do nome, é único e não muda | Duas abas do navegador em organizações diferentes não se confundem. O subdomínio pede DNS e certificado curinga, que nem toda instalação tem | y - subdomínio pedido em 2026-12-31 |
| Remetente | `norep-ninbi@gmail.com`, provisório, só como exemplo de configuração | Resposta do usuário: a conta ainda será criada | y - provisório |
| Organizações por pessoa | Pode criar até 3; ser convidada não tem limite | Freia abuso no cadastro aberto; ajustável por variável | y - aprovado com a spec |
| E-mail | SMTP por variável de ambiente, obrigatório a partir da fase 3 | Confirmação, convite e senha esquecida dependem dele; hoje o NinBI não envia e-mail | y - aprovado com a spec |
| Primeiro acesso, pedido de cadastro com aprovação e senha provisória definida pelo Admin | Saem na fase 3, trocados por cadastro, convite e "Esqueci minha senha" | Com "só saas" não têm mais uso; o Admin de um cliente tomaria a conta de alguém que também é de outro | y - consequência |
| Bancos em rede privada | O operador libera hosts em `NINBI_ALLOWED_PRIVATE_HOSTS`, vazio por padrão | A instalação atual e o ambiente de desenvolvimento podem usar bancos na rede interna, que a fase 1b bloquearia | y - usuário avisado; "Corrigir tudo" |
| Primeira conta de uma instalação nova | O operador se cadastra com um e-mail de `NINBI_PLATFORM_ADMINS`, mesmo com o cadastro fechado | Sem isso não há Admin para convidar | y |
| Voltar de versão | Só restaurando o backup feito antes de migrar | A imagem antiga não conhece organizações; gravar nos dois formatos daria falsa segurança | y |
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
4. IF uma operação roda sem organização definida, em conexão nova ou reutilizada do pool, THEN o banco SHALL devolver zero linhas das tabelas de organização, sem erro [ORG-04]
5. IF um dashboard aponta para uma conexão de outra organização, ou um compartilhamento ou equipe aponta para quem não é membro, THEN o banco SHALL recusar a gravação [ORG-05]
6. The system SHALL exigir nome único de conexão e de equipe dentro da organização, e permitir o mesmo nome em organizações diferentes [ORG-06]
7. WHEN o dono busca destinatários para compartilhar THEN o sistema SHALL oferecer só membros ativos e equipes da organização, e "Todos da organização" [ORG-07]
8. WHEN o assistente ou a geração por IA é usada THEN o sistema SHALL usar o LLM, o schema e o histórico da organização atual, e nada de outra [ORG-08]
9. WHEN um Admin abre "Usuários", "Dashboards", "Conexões" ou "LLM" THEN o sistema SHALL mostrar só os da organização atual [ORG-09]
10. The system SHALL ter um teste automatizado que chama toda rota e toda ferramenta MCP com recursos de outra organização e que falha quando uma rota nova não está coberta [ORG-10]

**Independent Test**: Criar A e B com um recurso de cada tipo e, como Admin de A, chamar todas as rotas com os ids de B: todas respondem 404 e B fica intacta.

### P1: Subdomínio de cada organização

Valem com `NINBI_TENANT_SUBDOMAINS=true`:

- WHEN alguém abre `<slug>.<endereço do NinBI>` THEN o sistema SHALL abrir a organização desse slug, com caminhos sem `/o/<slug>` [SUB-01]
- WHEN a pessoa entra em um endereço THEN a sessão, o tema e a última organização SHALL valer no principal e em todos os subdomínios; o seletor SHALL levar ao subdomínio da outra organização, e sair SHALL encerrar a sessão em todos [SUB-02]
- WHEN alguém abre `/o/<slug>/...`, em qualquer endereço, ou uma página no endereço principal THEN o sistema SHALL levar à mesma página no subdomínio da organização, a última usada no segundo caso [SUB-03]
- IF a organização da requisição não é a do subdomínio aberto THEN a API SHALL responder "Organização não encontrada" [SUB-04]
- WHILE a variável não é `true` o sistema SHALL funcionar como antes, com `/o/<slug>`; com ela e um IP ou `localhost` em `NINBI_PUBLIC_URL`, a API SHALL NOT iniciar [SUB-05]
- WHEN o nome da organização dá um endereço reservado, como `admin`, `www` ou `api`, THEN o slug SHALL ganhar um número [SUB-06]

### P1: Atualizar a instalação atual ⭐ MVP

11. WHEN a migração roda em uma instalação com dados THEN o sistema SHALL criar uma organização "Minha organização" e pôr nela todos os usuários, com o mesmo papel e situação, e todos os recursos existentes [MIG-01]
12. WHEN a migração termina THEN as contagens de usuários, conexões, dashboards, widgets, equipes e compartilhamentos SHALL ser as mesmas de antes, e as sessões e aplicativos autorizados SHALL continuar valendo [MIG-02]
13. WHEN alguém abre um endereço antigo, como `/dashboards/<id>` ou `/configuracoes/<aba>`, THEN o sistema SHALL levar ao novo endereço na única organização da pessoa ou, havendo várias, na última usada [MIG-03]
14. WHEN a fase 3 é instalada THEN as contas ativas SHALL continuar valendo sem nova confirmação; quem ainda tem senha provisória SHALL trocá-la no próximo login, como hoje; e pedidos de cadastro pendentes SHALL virar convites vencidos, que o Admin pode reenviar [MIG-04]
15. IF a migração falha THEN o banco SHALL ficar como estava, e a API SHALL NOT iniciar; a imagem anterior não funciona no banco já migrado, e voltar a ela SHALL exigir o backup feito antes da migração [MIG-05]

**Independent Test**: Restaurar uma cópia da instalação atual, migrar, comparar as contagens e abrir um link antigo.

### P1: Criar conta e organização ⭐ MVP

16. WHEN uma pessoa envia "Criar conta" com nome, e-mail e nome da organização, sem senha, THEN o sistema SHALL mostrar "Enviamos um link para o seu e-mail" e enviar um link válido por 24 h, de uso único; SHALL NOT criar conta nem organização antes do link [CONTA-01]
17. IF o e-mail já tem conta THEN a tela SHALL ser idêntica, e o e-mail enviado SHALL oferecer entrar ou redefinir a senha [CONTA-02]
18. WHEN a pessoa abre o link válido THEN o sistema SHALL pedir a senha; WHEN ela a define THEN SHALL criar a conta e a organização com ela como Admin, gastar o link e abrir a página inicial. Só abrir o link SHALL NOT gastá-lo, porque filtros de e-mail abrem links sozinhos [CONTA-03]
19. IF o link venceu ou já foi usado THEN o sistema SHALL mostrar "Este link não vale mais" e oferecer enviar outro [CONTA-04]
20. IF o cadastro não foi confirmado THEN o login SHALL ser recusado com a mensagem de credenciais inválidas de hoje, como para um e-mail sem conta, e o pedido SHALL ser apagado após 7 dias [CONTA-05]
21. IF um mesmo IP pede mais de 5 contas ou links em uma hora THEN o sistema SHALL responder 429 [CONTA-06]
22. WHEN alguém usa "Esqueci minha senha" THEN o sistema SHALL mostrar a mesma mensagem com ou sem conta e enviar um link válido por 1 h; trocar a senha SHALL encerrar as sessões e revogar os aplicativos do usuário (AD-148) [CONTA-07]
23. IF o envio do e-mail falha THEN o sistema SHALL registrar o erro sem o link nem o endereço completo, e a pessoa SHALL poder pedir outro envio [CONTA-08]
24. WHILE `NINBI_SIGNUP_ENABLED=false` o sistema SHALL aceitar cadastro só de e-mails em `NINBI_PLATFORM_ADMINS`, com o mesmo link e a mesma tela; para os demais a tela SHALL ser idêntica e nenhum e-mail SHALL ser enviado [CONTA-09]

### P1: Convidar e gerenciar membros ⭐ MVP

25. The system SHALL chamar "Membros" a aba "Usuários"; WHEN um Admin convida um e-mail com um papel THEN o sistema SHALL enviar um link válido por 7 dias e mostrar o convite como "Pendente", com "Reenviar" e "Cancelar" [MEMB-01]
26. WHEN a pessoa convidada abre o link THEN o sistema SHALL pedir login, ou nome e senha se ela não tem conta, e SHALL torná-la membro com o papel do convite; um cadastro pendente do mesmo e-mail conta como sem conta e SHALL ser descartado [MEMB-02]
27. IF quem está logado tem outro e-mail THEN o sistema SHALL recusar com "Este convite é para outro e-mail" [MEMB-03]
28. WHEN um Admin muda o papel ou desativa um membro THEN a mudança SHALL valer na próxima requisição e só nessa organização; desativar SHALL revogar os aplicativos dele nessa organização [MEMB-04]
29. IF a mudança deixaria a organização sem Admin ativo THEN o sistema SHALL recusar com a mensagem atual de último Admin [MEMB-05]
30. The system SHALL NOT permitir que um Admin defina a senha de outra pessoa [MEMB-06]

### P1: Trabalhar em mais de uma organização ⭐ MVP

31. The system SHALL mostrar no menu um seletor com o nome da organização atual, o papel do usuário nela, as demais organizações dele e "Nova organização", mesmo quando há uma só [TROCA-01]
32. WHEN o usuário troca de organização THEN o sistema SHALL abrir a página inicial da escolhida, sem mostrar nenhum dado da anterior, nem durante o carregamento [TROCA-02]
33. WHEN duas abas do navegador estão em organizações diferentes THEN cada ação SHALL valer só para a organização da URL daquela aba [TROCA-03]
34. IF a URL é de uma organização inexistente ou da qual o usuário não é membro ativo THEN o sistema SHALL mostrar "Organização não encontrada" nos dois casos [TROCA-04]
35. WHEN o usuário aciona "Nova organização" THEN o sistema SHALL criá-la com ele como Admin, até 3 por pessoa [TROCA-05]
36. IF o usuário não é membro ativo de nenhuma organização THEN o sistema SHALL mostrar uma página com "Nova organização" e "Sair" [TROCA-06]
37. WHEN o usuário autoriza um aplicativo MCP THEN o sistema SHALL pedir a organização, e o aplicativo SHALL alcançar só ela [TROCA-07]

### P1: Proteger o servidor compartilhado ⭐ MVP

**Why P1**: Hoje um Admin pode apontar uma conexão para qualquer host. Em um servidor compartilhado, isso alcançaria o PostgreSQL do próprio NinBI e a rede interna.

38. IF o host de uma conexão, a URL do LLM ou o endereço MCP resolve para endereço privado, de loopback, link-local ou reservado, e não está em `NINBI_ALLOWED_PRIVATE_HOSTS`, THEN o sistema SHALL recusar ao testar, ao salvar e a cada uso, com "Este endereço não é permitido" [SEG-01]
39. WHEN o sistema conecta a um host THEN SHALL usar o endereço que foi verificado, sem resolver o nome de novo, e SHALL aplicar a mesma regra a endereços que o servidor de destino indicar [SEG-02]
40. IF a organização já tem 10 consultas em andamento THEN a próxima SHALL esperar até 30 s e, sem vaga, responder "Muitas consultas ao mesmo tempo. Tente novamente." [SEG-03]
41. IF a organização atinge o limite de membros, conexões ou dashboards THEN criar outro SHALL ser recusado com o limite na mensagem; o que já existe SHALL continuar funcionando [SEG-04]
42. The system SHALL incluir o id da organização em cada linha de log de consulta, compartilhamento e IA, sem texto de consulta, dado do cliente nem segredo [SEG-05]
43. IF falta `NINBI_PUBLIC_URL` ou SMTP, ou se o endereço público é https sem cookie seguro, THEN a API SHALL NOT iniciar e SHALL dizer qual variável falta [SEG-06]

### P2: Operar o serviço

44. WHEN um operador (e-mail em `NINBI_PLATFORM_ADMINS`, com conta confirmada) abre "/plataforma" ou, com subdomínios, o endereço `admin.`, THEN o sistema SHALL listar as organizações com nome, criação, situação e número de membros, conexões e dashboards; para os demais, SHALL responder 404 [PLAT-01]
45. WHEN o operador suspende uma organização THEN os membros SHALL ver "Organização suspensa", e as consultas, a IA e o MCP dela SHALL parar na próxima requisição; reativar SHALL devolver tudo como estava [PLAT-02]
46. The system SHALL NOT dar ao operador acesso a dashboards, consultas ou conexões de uma organização da qual não é membro [PLAT-03]
- WHEN o operador cria uma organização com nome, endereço e e-mail do primeiro Admin THEN o sistema SHALL criá-la vazia e enviar o convite de Admin, e o operador SHALL NOT virar membro; endereço repetido, reservado ou inválido SHALL ser recusado no campo [PLAT-04]
- WHILE `NINBI_SIGNUP_ENABLED=false` o sistema SHALL deixar só o operador criar organizações: para os demais, "Nova organização" SHALL NOT aparecer, e a API SHALL recusar [PLAT-06]
- WHILE a organização está suspensa ou em exclusão o convite dela SHALL NOT criar conta nem participação; reaberta, o link SHALL voltar a valer até vencer [PLAT-02]
- WHILE ninguém entrou na organização o operador SHALL poder reenviar o convite, para o mesmo e-mail ou outro, e o link anterior SHALL deixar de valer; depois que alguém entra, SHALL NOT [PLAT-05]

### P2: Configurar e excluir a organização

47. WHEN um Admin muda o nome da organização (1 a 80 caracteres) THEN o novo nome SHALL aparecer para todos, e a URL SHALL NOT mudar [CONF-01]
48. WHEN um Admin aciona "Excluir organização" e digita o nome dela THEN o acesso SHALL ser bloqueado na hora e tudo SHALL ser apagado após 7 dias; antes disso, qualquer Admin dela SHALL poder cancelar [CONF-02]
49. WHEN a exclusão é concluída THEN conexões, dashboards, conversas, credenciais e convites SHALL sair do banco; as contas das pessoas SHALL permanecer [CONF-03]

## Entrega

Cada fase vai para produção sozinha, na ordem:

| Fase | Conteúdo | O que o usuário vê |
| ---- | -------- | ------------------ |
| 1. Isolamento | ORG, MIG-01, 02, 05 | Nada muda |
| 1b. Endereços permitidos | SEG-01, SEG-02 | Endereço interno é recusado, salvo os liberados |
| 2. Organização na URL e seletor | TROCA, MIG-03 | URL nova; seletor |
| 3. Conta, e-mail e convites | CONTA, MEMB, MIG-04, SEG-06 | Cadastro e convites; saem primeiro acesso e senha provisória |
| 4. Limites | SEG-03 a SEG-05 | Limites por organização |
| 5a. Subdomínios | SUB | Cada organização no próprio endereço |
| 5b. Operação | PLAT, CONF | Painel do operador, que cria as organizações, e exclusão |

**A fase 1b vem antes da 2** porque, com "Nova organização", qualquer usuário vira Admin da sua e pode cadastrar conexões.

O serviço **não pode ser aberto ao público antes da fase 4**. Até lá, a fase 3 precisa ficar com `NINBI_SIGNUP_ENABLED=false`, que fecha o cadastro para todos menos o operador (CONTA-09); convites funcionam.

**Open questions:** none - respondidas na aprovação.

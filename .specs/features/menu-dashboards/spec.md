# Menu dos Dashboards Specification

**Approved**: pendente. Pergunta 1 respondida em 2026-12-30 - user: "Administrador do dashboard/do tenant pode modificar os ícones." Falta aprovar os itens marcados com `n`.

## Problem Statement

Pedido do usuário: "Menu dos dashboards personalizavel com icones e retratil. botões retangulares, ao collapsar a sidebar mostra só os icones." Hoje os dashboards aparecem na sidebar só como texto, sem ícone, e a sidebar tem 240 px fixos, que saem da largura do dashboard.

## Já existe (não refazer)

- Ordem e grupos por usuário, arrastando (SIDE-01 a SIDE-17), em `sidebar_layouts` (AD-042).
- "Compartilhados comigo" (AD-051).
- Recolher um **grupo** (SIDE-07), guardado em `localStorage['ninbi-sidebar-collapsed']`. É outra coisa: esta feature recolhe a **sidebar inteira**.
- Menu de celular abaixo de 768 px, aberto pelo botão "Menu de navegação".

## Goals

- [ ] O dono do dashboard e o Admin escolhem o ícone dele, e todos veem o mesmo.
- [ ] Cada pessoa escolhe o ícone dos próprios grupos.
- [ ] Recolhido, o menu mostra só ícones, e a área do dashboard ganha 184 px.
- [ ] Todo item continua identificável com o menu recolhido, inclusive os que não têm ícone escolhido.

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| Cor por item | O pedido fala de ícones |
| Enviar imagem própria ou usar emoji | A lista fechada mantém o visual e evita guardar arquivos |
| Organizar arrastando com o menu recolhido | Sem nomes na tela é fácil errar; basta expandir |
| Largura ajustável pela borda | Não foi pedido |
| Ícones na lista de dashboards da "Visão geral" | O pedido é sobre o menu |

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Ícone do dashboard | É do dashboard, igual para todos | Resposta à pergunta 1 | y |
| Quem é "administrador do dashboard" | O dono. Com o Admin da organização, são os mesmos que hoje podem excluir e compartilhar; "pode editar" não basta | Leitura da resposta | n - suposição do design |
| Ícone do grupo | De cada usuário | O grupo só existe na sidebar de quem o criou (AD-013); ninguém mais o vê | n - suposição do design |
| Quando o ícone é gravado | Na hora, sem entrar em edição | Não mexe no conteúdo do dashboard nem conflita com quem o edita | n - suposição do design |
| Sem ícone escolhido | Dashboard mostra as iniciais do nome ("Recursos humanos" vira "RH"); grupo mostra a pasta | Um ícone padrão igual para todos deixaria o menu recolhido ilegível | n - suposição do design |
| Lista de ícones | 40 ícones do Lucide, já instalado, com nome e busca em português | Sem dependência nova | n - suposição do design |
| Grupo com o menu recolhido | Um ícone só; clicar abre ao lado a lista com os nomes | Mantém o menu curto | n - suposição do design |
| Recolhido ou expandido | Lembrado por navegador | Depende da tela, como já é com os grupos (AD-042) | n - suposição do design |
| Largura expandida | 256 px, no lugar de 240 | Compensa o espaço do ícone e do "…" | n - suposição do design |
| Celular | Não recolhe; segue o menu atual, com ícones e nomes | Ali o menu já fica escondido | n - suposição do design |

## Acceptance Criteria

**Botões**

1. The system SHALL desenhar cada item do menu (Visão geral, Novo dashboard, Novo grupo, dashboards, grupos, Configurações) como botão retangular de 44 px de altura, raio de 6 px e contorno de 1 px, com o ícone de 20 px à esquerda do nome [MENU-01]
2. WHEN um item está ativo THEN ele SHALL ter o fundo `--gradient-brand` e texto e ícone em `--primary-foreground` [MENU-02]
3. The system SHALL mostrar o botão "Ações de <nome>" ("…") em cada grupo e em cada dashboard cujo ícone o usuário pode trocar, sempre visível com o menu expandido; nos demais dashboards SHALL NOT mostrá-lo; no grupo SHALL haver uma seta que indica se ele está aberto [MENU-03]

**Ícones**

4. WHEN o usuário aciona "Trocar ícone", no "…" do item ou no menu da página do dashboard, THEN o sistema SHALL abrir "Ícone de “<nome>”", com busca, os 40 ícones e o atual marcado com `aria-pressed="true"` [MENU-04]
5. WHEN o usuário escolhe um ícone THEN o sistema SHALL fechar a janela, mostrar o ícone no item e gravá-lo: no dashboard, sem mudar a versão dele (AD-043), ou no grupo, na sidebar do usuário [MENU-05]
6. WHEN o usuário busca por um nome THEN o sistema SHALL filtrar sem diferenciar maiúsculas nem acentos; sem resultado, SHALL mostrar "Nenhum ícone encontrado" [MENU-06]
7. WHEN o usuário aciona "Usar as iniciais" (dashboard) ou "Usar a pasta" (grupo) THEN o sistema SHALL remover o ícone escolhido [MENU-07]
8. WHILE um dashboard não tem ícone escolhido o sistema SHALL mostrar as iniciais do nome atual, pela regra do avatar do usuário (`initialsOf`) [MENU-08]
9. IF quem não é dono do dashboard nem Admin tenta trocar o ícone pela API THEN o sistema SHALL responder 403 se a pessoa vê o dashboard e 404 se não vê [MENU-09]
10. WHEN o ícone de um dashboard muda THEN todos que o veem SHALL ver o novo no próximo carregamento do menu; WHEN o ícone de um grupo muda THEN o menu dos outros SHALL NOT mudar [MENU-10]
11. IF a gravação falha THEN o ícone anterior SHALL voltar e o sistema SHALL mostrar "Não foi possível salvar o ícone" [MENU-11]
12. WHEN o usuário move, agrupa ou solta um item THEN o ícone dele SHALL ser mantido; WHEN o grupo é excluído THEN o ícone dele SHALL ser descartado, e os dashboards SHALL manter os seus [MENU-12]
13. IF a API recebe um ícone fora da lista THEN SHALL responder 400 [MENU-13]

**Recolher**

14. WHEN o usuário aciona "Recolher menu" em telas de 768 px ou mais THEN a sidebar SHALL passar de 256 para 72 px e mostrar só o símbolo da marca e os ícones, em botões de 44 × 44 px [MENU-14]
15. WHEN o usuário aciona "Expandir menu" THEN os nomes SHALL voltar, com os grupos abertos ou fechados como estavam [MENU-15]
16. WHEN a página é recarregada no mesmo navegador THEN o menu SHALL abrir como foi deixado; sem armazenamento disponível, SHALL abrir expandido [MENU-16]
17. WHILE o menu está recolhido cada botão SHALL ter o nome do item como nome acessível e mostrá-lo em uma dica ao passar o cursor ou receber o foco [MENU-17]
18. WHEN o usuário aciona um grupo com o menu recolhido THEN o sistema SHALL abrir ao lado uma lista com o nome do grupo e os ícones e nomes dos dashboards dele; Esc ou clicar fora SHALL fechá-la e devolver o foco ao grupo; grupo sem dashboards SHALL mostrar "Grupo vazio" [MENU-18]
19. WHILE o dashboard aberto está dentro de um grupo e o menu está recolhido o botão do grupo SHALL aparecer como ativo [MENU-19]
20. WHILE o menu está recolhido o sistema SHALL trocar "Escuro / Claro" por um botão só, que alterna o tema; SHALL manter "Novo dashboard" para quem pode criar; e SHALL NOT mostrar "Novo grupo", o "…" nem permitir arrastar [MENU-20]
21. WHILE o menu está recolhido e a lista carrega o sistema SHALL mostrar três esqueletos de 44 × 44 px; IF a lista falha THEN SHALL mostrar um botão "Tentar novamente" com a mensagem de erro na dica [MENU-21]
22. WHEN a largura do menu muda THEN a grade SHALL se ajustar sem executar as consultas de novo, e a transição SHALL durar 150 ms, ou zero com `prefers-reduced-motion` [MENU-22]
23. WHILE os itens passam da altura a lista SHALL rolar na vertical, recolhida ou não, com "Configurações" sempre visível [MENU-23]

**Celular**

24. WHILE a tela tem menos de 768 px o sistema SHALL NOT mostrar "Recolher menu" e SHALL mostrar os itens com ícone e nome, sem mudar o estado guardado [MENU-24]

**O que já está salvo:** dashboards e sidebars continuam válidos e, até alguém escolher um ícone, mostram iniciais e pastas [MENU-25]

## Open questions

Nenhuma. Falta o usuário aprovar as suposições marcadas com `n`.

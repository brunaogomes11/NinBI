# Estilo das Abas Specification

**Approved**: pendente. Estilo escolhido em 2026-12-30 - user: "Estilo das abas: b - pasta". Falta aprovar os comportamentos marcados com `n` abaixo.

## Problem Statement

Pedido do usuário: "Me dê ideia de novos estilos de abas, o jeito que está, tá estranho e quase não dá pra perceber como editar/remover uma aba." Hoje a aba é um texto sublinhado. Renomear e excluir ficam num "…" cinza, solto ao lado de cada aba, que só existe depois de clicar em "Editar" no dashboard. Fora da edição, nada indica que as abas podem ser mudadas.

## Já existe (não refazer)

- Trocar, criar, renomear e excluir aba, com confirmação quando há widgets (TAB-01 a TAB-07), em `DashboardTabsBar.tsx`.
- Barra que rola na horizontal sem quebrar linha (TAB-08).
- Mudanças vão para o rascunho e só são gravadas em "Salvar" (AD-043).

## Goals

- [ ] Quem pode editar vê como renomear e excluir a aba ativa sem abrir menu nenhum.
- [ ] A aba ativa se distingue das outras por mais do que a cor e se liga visualmente aos widgets dela.

## Estilos avaliados

Escolhido: **B. Pasta**. `mockup.html` mostra só ele, com widgets dentro da moldura.

| Estilo | Aba ativa | A favor | Contra |
| ------ | --------- | ------- | ------ |
| A. Botões retangulares | Contorno, fundo e faixa de 3 px embaixo | Mesma linguagem do novo menu; não mexe na grade | Ocupa um pouco mais de largura |
| **B. Pasta** (escolhido) | Ligada à moldura do conteúdo | Familiar, como no navegador | Exige moldura em volta da grade, que tira 26 px de largura dos widgets |
| C. Trilho | Preenchida em ciano, dentro de um bloco | A ativa é a mais evidente | Compete com o item ativo do menu; aperta com muitas abas |
| D. Sublinhado reforçado | Fundo leve e faixa grossa | Menor mudança | Continua parecido com o que incomodou |

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| Reordenar abas, duplicar aba, mover widget entre abas | Não foram pedidos; já estavam fora em `dashboards-consultas` |
| Ícone ou cor por aba | Não foi pedido |
| Abas da página "Configurações" | O pedido é sobre as abas do dashboard |
| Escolha de estilo pelo usuário final | O produto terá um estilo só |

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Estilo | B. Pasta | Escolha do usuário | y |
| Fundo da moldura | O da página, não o dos cards | Com o fundo dos cards, os widgets sumiriam na moldura | n - suposição do design |
| Onde ficam as ações | Lápis e lixeira dentro da aba ativa; as outras mostram só o nome | Visível sem poluir; clicar na aba já revela as ações dela | n - suposição do design |
| Fora da edição | Botão "Editar abas" no fim da barra, só para quem pode editar; entra no modo de edição do dashboard | Hoje não há pista nenhuma | n - suposição do design |
| Renomear | No próprio lugar, sem janela | Menos passos | n - suposição do design |
| Aba nova | Já nasce com o nome em edição | "Aba 3" quase sempre é trocado | n - suposição do design |
| Aba ativa após excluir | A seguinte; se era a última, a anterior | Hoje volta sempre para a primeira | n - suposição do design |

## Acceptance Criteria

**Aparência**

1. The system SHALL desenhar cada aba inativa com 36 px de altura, cantos superiores de 10 px, contorno de 1 px `--border`, fundo `--card-elevated` e texto `--muted-foreground`, com 4 px entre abas, alinhadas pela base [ABA-01]
2. WHEN uma aba está ativa THEN ela SHALL ter 42 px de altura, fundo `--background`, texto `--foreground`, faixa superior de 3 px `--accent-text` e nenhuma linha entre ela e a moldura [ABA-02]
3. WHEN o nome passa de 200 px THEN o sistema SHALL cortá-lo com reticências e manter o nome inteiro em `title` [ABA-03]

**Edição**

4. WHILE o dashboard está em edição a aba ativa SHALL mostrar os botões "Renomear aba <nome>" (lápis) e "Excluir aba <nome>" (lixeira), de 32 × 32 px, dentro do contorno dela; as demais SHALL mostrar só o nome [ABA-04]
5. The system SHALL NOT mostrar o botão "Menu da aba <nome>" [ABA-05]
6. WHEN o usuário aciona o lápis, dá duplo clique no nome ou tecla F2 na aba focada, em edição, THEN o nome SHALL virar um campo com o texto selecionado e os botões "Confirmar nome" e "Cancelar" [ABA-06]
7. WHEN o usuário tecla Enter, aciona "Confirmar nome" ou tira o foco da aba com um nome de 1 a 40 caracteres THEN o rascunho SHALL receber o novo nome [ABA-07]
8. WHEN o usuário tecla Esc ou aciona "Cancelar" THEN o nome anterior SHALL voltar e o foco SHALL ir para a aba [ABA-08]
9. IF o nome está vazio THEN Enter e "Confirmar nome" SHALL manter o campo aberto, com `aria-invalid="true"` e a mensagem de nome obrigatório; tirar o foco SHALL restaurar o nome anterior [ABA-09]
10. WHEN o usuário aciona a lixeira, ou tecla Delete na aba focada em edição, em uma aba com widgets THEN o sistema SHALL pedir a confirmação de TAB-05; sem widgets, SHALL excluir direto [ABA-10]
11. WHILE há uma única aba a lixeira SHALL ficar desabilitada, com a dica "O dashboard precisa de ao menos uma aba" [ABA-11]
12. WHEN a aba ativa é excluída THEN a seguinte SHALL ficar ativa ou, se ela era a última, a anterior [ABA-12]
13. WHEN o usuário aciona "Nova aba" THEN o sistema SHALL criar "Aba N" (TAB-03), ativá-la, rolar até ela e abrir o nome em edição [ABA-13]
14. WHILE a barra rola na horizontal "Nova aba" e "Editar abas" SHALL continuar visíveis, fora da área que rola [ABA-14]

**Fora da edição**

15. WHILE o dashboard está em visualização e o usuário pode editá-lo o sistema SHALL mostrar "Editar abas" no fim da barra; acioná-lo SHALL entrar em edição (EDIT-01) mantendo a aba ativa [ABA-15]
16. IF o usuário não pode editar THEN o sistema SHALL NOT mostrar "Editar abas", lápis, lixeira nem "Nova aba" [ABA-16]

**Teclado e tela estreita**

17. WHEN o foco está em uma aba THEN as setas esquerda e direita, Home e End SHALL mover o foco entre as abas e ativá-las; só a aba ativa SHALL estar na ordem do Tab [ABA-17]
18. WHEN uma aba fica ativa THEN a barra SHALL rolar até mostrá-la inteira [ABA-18]
19. WHEN a tela mede 390 px THEN a barra SHALL ficar em uma linha, sem rolagem horizontal da página, com lápis e lixeira visíveis na aba ativa [ABA-19]

**Moldura**

20. The system SHALL envolver o conteúdo da aba ativa em uma moldura com contorno de 1 px `--border`, fundo `--background`, raio de 14 px (0 no canto superior esquerdo) e 12 px de espaço interno, ou 8 px em telas de menos de 768 px [ABA-20]
21. WHILE a aba está vazia a moldura SHALL ter no mínimo 180 px de altura e mostrar "Esta aba está vazia" (TAB-07) [ABA-21]
22. WHEN a moldura estreita a grade THEN as regras de tamanho (TAM-06, TAM-17, TAM-18) SHALL valer para a largura interna, e o layout salvo SHALL NOT mudar [ABA-22]
23. WHEN um widget é arrastado ou exportado em PNG THEN a moldura SHALL NOT cortá-lo nem aparecer na imagem [ABA-23]

**Dashboards já salvos:** nada muda nos dados nem no contrato da API.

## Open questions

Nenhuma sobre o estilo. Falta o usuário aprovar as suposições marcadas com `n`.

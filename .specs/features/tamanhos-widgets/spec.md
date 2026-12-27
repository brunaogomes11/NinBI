# Tamanhos de Widget Specification

**Approved**: 2026-12-24 - user: "brabo curti, pode implementar" (resposta ao mockup e às 4 perguntas; vale a opção recomendada de cada uma)

## Problem Statement

Hoje o widget é arrastado e redimensionado livremente (grade de 12 colunas, mínimo 2×2), e o conteúdo é o mesmo em qualquer tamanho: gráficos e tabelas apertados ficam ilegíveis. O usuário quer montar o dashboard no visual que preferir, com três tamanhos (Pequeno, Médio, Grande), responsivos, em que o tamanho menor mostra menos coisas.

## Já existe (não refazer)

- Arrastar pelo título em modo de edição, com compactação vertical (AD-046).
- Layout salvo como `x`, `y`, `w`, `h` por widget, gravado no `PUT` do dashboard (AD-043).
- Empilhamento abaixo de 560 px em modo de visualização.
- 10 visualizações em `WidgetVisualization`; corte de 12 categorias em pizza, radar e radial.

## Goals

- [ ] Quem edita escolhe P, M ou G em qualquer widget e o posiciona arrastando.
- [ ] Cada visualização mostra, em cada tamanho, exatamente o que a matriz abaixo define.
- [ ] O dashboard é legível em 1280, 768 e 390 px sem rolagem horizontal da página.

## Conflito com decisão ativa

**AD-011** diz que o usuário "arrasta e redimensiona os widgets" numa grade. Três tamanhos fixos trocam o redimensionamento livre. Troca aprovada com o design; registrada em AD-152, que refina AD-011 e AD-046.

## Out of Scope

| Feature | Reason |
| ------- | ------ |
| Layout diferente por usuário | Pergunta 2: um layout por dashboard |
| Layout salvo por dispositivo (tablet, celular) | O arranjo menor é derivado do salvo |
| "Ver tudo" / abrir o widget em tela cheia | Não foi pedido |
| Tipos novos de gráfico | AD-009 |

## Tamanhos

| Tamanho | Colunas × linhas | Altura | Largura numa grade de 960 px |
| ------- | ---------------- | ------ | ---------------------------- |
| Pequeno (P) | 3 × 2 | 176 px | 228 px |
| Médio (M) | 6 × 4 | 368 px | 472 px |
| Grande (G) | 12 × 5 | 464 px | 960 px |

## Matriz tipo × tamanho

| Tipo | Pequeno | Médio | Grande |
| ---- | ------- | ----- | ------ |
| Área / Linha | Último valor da 1ª série e seu rótulo; minigráfico da 1ª série; sem eixos, grade, legenda | Eixos, grade, até 3 séries, legenda se ≥ 2, rótulos de X espaçados; aviso "Mostrando 3 de N séries" | Todas as séries, eixos, grade, legenda |
| Barras | Maior valor da 1ª série e sua categoria; as 6 primeiras barras sem eixos; "+N categorias" | 8 primeiras categorias, até 3 séries, eixos; "Mostrando 8 de N categorias" | Todas as categorias e séries, eixos, legenda |
| Pizza | Rosca "maior item × resto", com % e nome do maior | 4 maiores + "Outros", legenda com nome e % | 12 primeiras linhas + "Outros" com a soma das omitidas, aviso "Mostrando X de N categorias", que conta só as válidas; legenda com nome, valor e % |
| Radial | 3 primeiras barras; valor e nome do maior; "+N itens" | 5 primeiras, legenda; "+N itens" | Até 12 (regra atual), legenda |
| Radar | 1ª série, sem rótulos de eixo nem legenda | Até 2 séries, rótulos e legenda; "Mostrando 2 de N séries" | Todas as séries, rótulos e legenda |
| KPI | Valor (26 px) e chip de variação | Valor (38 px), chip e nome da coluna | Valor (48 px), chip e nome da coluna |
| Tabela | 2 primeiras colunas, 2 primeiras linhas, sem ordenação nem paginação; "+N linhas · +N colunas" | 4 primeiras colunas, ordenação, paginação atual, rolagem; "Mostrando 4 de N colunas" | Todas as colunas, ordenação, paginação |
| Lista | 3 itens, texto principal e 1º valor; "+N itens" | Todos (rolagem), com texto secundário e 1º valor | Todos, com texto secundário e os 2 valores |
| Mapa | Pontos sem rótulo, dica nem zoom; "N pontos" | Pontos com dica e botões de zoom | Pontos com rótulo (chip atual), dica e zoom |

Avisos "+N" e "Mostrando X de N" só aparecem quando algo foi de fato omitido.

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --------------------- | -------------- | --------- | ---------- |
| Redimensionamento livre | Sai; ficam os botões P, M, G | Pedido "3 tipos" | y (pergunta 1) |
| Quem monta o visual | Quem tem permissão de editar; vale para todos que veem | AD-043, AD-048 | y (pergunta 2) |
| Conteúdo do Pequeno | Número-resumo e minigráfico | Legível em 228 × 176 px | y (pergunta 3) |
| Dimensões dos tamanhos | 3×2, 6×4, 12×5 | Quatro P ou dois M por linha | y (pergunta 4) |
| Conteúdo × espaço real | Usa o menor entre o tamanho escolhido e o que cabe | "Todas responsivas" | n - suposição do design, não perguntada |
| Tablet e celular | Rearranjo só de exibição; o salvo não muda | Evita estragar o arranjo de desktop | n - suposição do design, não perguntada |
| Edição abaixo de 560 px | Troca tamanho; não arrasta | 12 colunas em 358 px não servem | n - suposição do design, não perguntada |
| Dashboards já salvos | Mantêm `x`, `y`, `w`, `h`; nada é migrado; nenhum botão fica marcado se a medida não for um dos três | Sem surpresa para quem já montou | n - suposição do design, não perguntada |
| Widget novo | M (6 × 4), no lugar do atual 4 × 4 | Um dos três tamanhos | n - suposição do design, não perguntada |
| IA e assistente | `create_widget`, `resize_widget` e geração de dashboard arredondam para o tamanho mais próximo | Mesma regra para todos | n - suposição do design, não perguntada |
| Clique para filtrar | Vale nas marcas visíveis que representam uma linha; "Outros" e "resto" não filtram | XFL-02 | n - suposição do design, não perguntada |
| Exportação | CSV leva tudo; PNG leva o que está na tela | AD-108 | n - suposição do design, não perguntada |

## Acceptance Criteria

1. WHEN o dashboard está em edição THEN cada card SHALL mostrar os botões "P", "M", "G" com nomes acessíveis "Pequeno", "Médio", "Grande" [TAM-01]
2. WHEN o usuário escolhe um tamanho THEN o widget SHALL passar a 3×2, 6×4 ou 12×5, com `x = min(x, 12 − w)`, sem sobrepor outro, e o botão SHALL ficar com `aria-pressed="true"` [TAM-02]
3. WHEN o dashboard está em edição THEN o sistema SHALL NOT mostrar a alça de redimensionamento [TAM-03]
4. WHEN o usuário salva e recarrega THEN cada widget SHALL ter os mesmos `x`, `y`, `w`, `h` [TAM-04]
5. WHEN o tamanho é calculado de um layout salvo THEN ele SHALL ser P se `w ≤ 3` ou `h ≤ 2`; G se `w ≥ 9` e `h ≥ 5`; senão M [TAM-05]
6. WHEN o card mede menos de 280 px de largura ou 240 px de altura THEN o conteúdo SHALL ser o de P; senão, com menos de 640 px de largura, no máximo o de M; o conteúdo nunca passa o do tamanho escolhido [TAM-06]
7. WHEN a visualização é desenhada THEN ela SHALL seguir a célula correspondente da matriz (um critério de teste por tipo): área/linha [TAM-07], barras [TAM-08], pizza [TAM-09, ver ajuste abaixo], radial [TAM-10], radar [TAM-11], KPI [TAM-12], tabela [TAM-13], lista [TAM-14], mapa [TAM-15]
8. WHEN o tamanho muda THEN o sistema SHALL redesenhar sem executar a consulta de novo [TAM-16]
9. WHEN a grade mede menos de 560 px THEN os widgets SHALL ficar um por linha, em ordem de `y` e `x`, com a altura salva, inclusive em edição, sem arrasto [TAM-17]
10. WHEN a grade mede de 560 a 899 px em visualização THEN widgets P SHALL ocupar 6 colunas e M e G 12, em ordem de `y` e `x` [TAM-18]
11. WHEN o rearranjo de TAM-17 ou TAM-18 acontece THEN o layout salvo SHALL NOT mudar [TAM-19]
12. WHEN o título do widget está focado em edição (grade ≥ 560 px) THEN as setas SHALL movê-lo: esquerda/direita uma coluna quando há espaço livre e, com um vizinho da mesma linha no caminho, trocando de lado com ele (TAM-38); cima/baixo passando o vizinho [TAM-20, atualizado em 2026-12-27]
13. WHEN o usuário arrasta o título com o dedo THEN o widget SHALL se mover e a página SHALL NOT rolar pelo gesto [TAM-21]
14. WHEN quem vê não pode editar, ou não está em edição, THEN o sistema SHALL NOT mostrar botões de tamanho nem permitir arrastar [TAM-22]
15. WHEN o widget está carregando, vazio, sem consulta ou com erro THEN nos três tamanhos SHALL mostrar as mensagens atuais; em P a mensagem SHALL ter no máximo 3 linhas, com o texto inteiro em `title`, e "Tentar novamente" SHALL continuar visível [TAM-23]
16. WHEN um título, categoria, célula ou item não cabe THEN o sistema SHALL cortar com reticências e manter o texto inteiro na dica [TAM-24]
17. WHEN a IA cria ou redimensiona um widget THEN o resultado SHALL ser um dos três tamanhos: P se `w ≤ 3`; G se `w ≥ 9`; senão M [TAM-25]

**Servidor MCP, acréscimo pós-aprovação** (2026-12-24, pedido do usuário: "corrigir pro mcp especificar qual o tamanho de cada widget tbm"):

18. WHEN uma ferramenta do MCP devolve o `layout` de um widget THEN SHALL devolver também `size` (P, M ou G, por TAM-05) e `freeSize`, verdadeiro quando `w`/`h` não são exatamente um dos três tamanhos [TAM-26]
19. WHEN a IA cria um widget THEN SHALL poder informar `size`; só com `size`, o NinBI posiciona; sem `size` nem `w`/`h`, o widget nasce M [TAM-27]
20. WHEN a IA informa `w`/`h` THEN a medida SHALL virar um dos três tamanhos pela regra de TAM-25; IF `size` e `w`/`h` discordam THEN o NinBI SHALL recusar a chamada com uma mensagem que diz a medida de `size` [TAM-28]
21. WHEN a IA move um widget sem `size`, ou repetindo a `w`/`h` atual, THEN a medida SHALL NOT mudar, inclusive a livre [TAM-29]
22. WHEN a medida de um widget é definida THEN SHALL continuar valendo `x + w <= 12` e a recusa por sobreposição, com o tamanho final na mensagem; a resposta de `edit_dashboard` e de `create_dashboard` SHALL trazer o tamanho e o layout finais dos widgets criados ou movidos. Só com `size`, o widget movido fica no lugar, recua se passar da borda e desce se bater em outro [TAM-30]
23. WHEN a IA lista as ferramentas THEN as descrições SHALL informar a medida de P, M e G, o que cada um mostra e quando usar [TAM-31]
24. IF `update_widget` traz `size` ou `layout` THEN o NinBI SHALL recusar a chamada, sem gravar nada, com uma mensagem que aponta `move_widget` [TAM-32]
25. IF `size` vem dentro de `layout` THEN o NinBI SHALL recusar a chamada, sem gravar nada, com uma mensagem que diz para informar `size` na operação [TAM-33]

**TAM-24, ajuste pós-aprovação** (2026-12-24, decidido pelo usuário: "Reservar espaço na borda"): no eixo X nenhum rótulo é deslocado; todos ficam centrados no próprio ponto, o gráfico reserva margem lateral para meio rótulo da ponta (com teto) e pula os que não cabem com 4 px de folga entre vizinhos.

**TAM-09, ajuste pós-aprovação** (2026-12-24, decidido na devolução 1 do testador e confirmado pelo usuário no mesmo dia: "Manter fatia Outros"): a porcentagem de uma fatia é sempre sobre o total de todas as linhas válidas, em P, M e G. Em G aparecem as 12 primeiras linhas, o aviso "Mostrando X de N categorias", que conta só as válidas, e uma fatia "Outros" com a soma das omitidas, que não filtra ao clicar.

**Troca de lado no arrasto, acréscimo pós-aprovação** (2026-12-27, relato do usuário em produção: "ao tentar movimentar para as laterais um do outro, tá indo o widget pra baixo e não 'invertendo'"). "Mesma linha" é o mesmo `y`.

26. WHEN o usuário arrasta um widget sobre um vizinho da mesma linha THEN os dois SHALL trocar de lado: com a mesma medida, trocam de posição; com larguras diferentes, invertem a ordem na faixa que ocupavam; com três ou mais, o arrastado entra na posição do alvo e os do meio deslizam para fechar a vaga. Sem sobreposição e dentro das 12 colunas. A troca na mesma linha SHALL acontecer sempre que couber, mesmo que o que está embaixo precise descer (só o que a compactação exigir); não cabe quando um widget que começa acima atravessa o lugar de destino. Recusada a troca com o vizinho mais distante alcançado, SHALL valer a do alcançado antes dele, até o imediato; só sem nenhuma o vizinho é empurrado [TAM-34]
27. WHEN o arrasto está em curso THEN a troca SHALL acontecer só quando a borda da frente do arrastado alcança a metade do vizinho; antes disso o vizinho SHALL NOT se mover; a sombra SHALL mostrar o destino, o que se solta SHALL ser o que se via, o arranjo SHALL NOT mudar com o ponteiro parado, e voltar o ponteiro SHALL restaurar o arranjo original [TAM-35]
28. WHEN o arrasto vai para espaço vazio, para outra linha (mais de meia altura do arrastado) ou a troca não cabe THEN SHALL valer o comportamento anterior, em que quem está no destino é empurrado; o arrasto vertical SHALL dar o mesmo arranjo que o arrasto célula a célula sem a troca [TAM-36]
29. WHEN há troca THEN cada widget SHALL manter `w` e `h`, inclusive a medida livre, e nada SHALL ser gravado sem gesto do usuário (TAM-19 continua) [TAM-37]
30. WHEN o usuário usa a seta para o lado contra um vizinho da mesma linha THEN os dois SHALL trocar de lado [TAM-38]
31. WHEN o ponteiro passa da borda da grade durante o arrasto THEN o widget arrastado SHALL ficar dentro dela, acompanhando o ponteiro, e a área de conteúdo SHALL NOT rolar para o lado [TAM-39]
32. WHEN um widget alto tem ao lado, numa mesma coluna, dois ou mais widgets cujas linhas cabem nas linhas dele THEN a pilha SHALL trocar de lado como um bloco, seja arrastando (ou usando a seta em) o alto ou qualquer widget da pilha; o alto é o vizinho imediato daquele lado; a troca em que o bloco se move SHALL NOT deixar nenhum widget mais abaixo do que estava, e uma pilha que fica onde está SHALL NOT mudar a regra do par (TAM-34); IF algum item passa das linhas do alto ou invade outra coluna THEN não há bloco e vale a regra do par da mesma linha (TAM-34) [TAM-40]

**Open questions:** none - as 4 foram resolvidas na aprovação.

# Tamanhos de Widget - Verificação

**Data**: 2026-12-27 (testador, 12ª rodada) | **Código**: 8c66d8c | **Veredito**: APROVADO NOS TESTES

## 12ª rodada: arrasto por cima de vários vizinhos

Ao mesmo tempo: `pnpm lint`, `pnpm build` seguido de `pnpm typecheck` e a suíte `web` (781) passaram (Node 22). `contracts` e `api` não foram tocados nem rodados. Chromium com mouse real e API falsa, 1920x1080.

| ID | Prova | Resultado |
| -- | ----- | --------- |
| TAM-34 | Chromium: caso do revisor de 2 a 6 colunas (`a 3,0`, `b 0,0`, `c 6,4`, `p1 9,0`, `p2 9,2`) e o espelhado; PPPP até o fim nos dois sentidos; M ao lado de dois P | passou |
| TAM-34, TAM-37 | varredura própria descartável: 313.773 arrastos por cima de dois ou mais vizinhos, sem sobreposição, medidas preservadas, dentro das 12 colunas; 404 empurrões, todos com widget que começa acima atravessando o destino da troca imediata. A dos vizinhos imediatos (242.563) segue sem falha | passou |
| TAM-35 | Chromium, arrasto contínuo até o fim e de volta: nenhum arranjo repetido na ida, parado sem mudança, voltar desfaz, solto = sombra | passou |
| TAM-34 (usuário) | Chromium: dois sentidos, salvar e recarregar, 48 casos (1920, 1280 e toque emulado) | passou |
| TAM-36 | Chromium: colunas de 2 e 3 cards, solturas iguais às da `main` | passou |

A observação da 11ª rodada (empurrão a partir de 5 colunas) está corrigida.

---

## 11ª rodada: pilha que não entra na troca

Ao mesmo tempo: `pnpm lint`, `pnpm build` seguido de `pnpm typecheck` e a suíte `web` passaram (Node 22). `contracts` e `api` não foram tocados nem rodados. Chromium 1920x1080, mouse real e setas, API falsa; toque e 1280 não repetidos.

| ID | Prova | Resultado |
| -- | ----- | --------- |
| TAM-34, TAM-38 | grid-drag.test; Chromium: caso do revisor com 3 colunas e pela seta (`a 3,0`, `b 0,0`, `c 6,4`, `p1 9,0`, `p2 9,2`); caso do usuário | passou |
| TAM-34, TAM-37, TAM-38 | varredura própria descartável, função pura, gerador próprio: 242.563 movimentos de vizinhos imediatos (arrasto e seta à direita) sem empurrão; com o `grid-layout.ts` de b8f7a00, 1.001 falhas. Outra, de 485 mil movimentos nos dois sentidos, sem empurrão, sem sobreposição e com medidas preservadas | passou |
| TAM-35 | Chromium: parado sem mudança, voltar desfaz, solto = sombra | passou |
| TAM-36 | Chromium: colunas de 2 e 3 cards, todas as linhas de soltura iguais às da `main` | passou |
| TAM-40 | Chromium: M ao lado de dois P; duas pilhas com o alto no meio; alto distante | passou |

Observação (não bloqueia): no caso do revisor, `a` troca com `b` de 2 a 4 colunas; a partir de 5 passa da metade da pilha `p1`/`p2`, essa troca é recusada e tudo é empurrado (`a 6,0`, `b 6,4`, `c 6,6`, `p1 9,4`, `p2 9,6`), sem voltar à troca com `b`. Voltar o ponteiro desfaz. Em b8f7a00 e na `main` o empurrão já acontecia nessas colunas.

---

## 10ª rodada: troca de lado no arrasto (TAM-34 a TAM-40, TAM-20)

Ao mesmo tempo, em fb1ed6f: `pnpm lint`, `pnpm build` seguido de `pnpm typecheck`, `pnpm migrations:check` e a suíte `web` passaram (Node 22; o projeto pede 24). Com os 5 testes do testador (770 sem eles), `web` passou com 775. `contracts` e `api` não foram tocados nem rodados. Chromium com mouse real e API falsa, comparado com uma cópia de `origin/main`; toque só emulado.

| ID | Prova | Resultado |
| -- | ----- | --------- |
| TAM-34 | grid-layout.test, grid-drag.test, DashboardGrid.test; Chromium: caso do usuário nos dois sentidos, lento e rápido, com salvar e recarregar (48 casos); `a` 6x4, `b` 6x5 e `c` embaixo; P ao lado de M com algo embaixo | passou |
| TAM-35 | Chromium: ponteiro parado sem mudança, voltar desfaz, solto = sombra | passou |
| TAM-36 | grid-layout.test, grid-drag.test; Chromium: colunas de 2 e 3 cards (4,4; 4,4,4; 2,5,4), 93 solturas iguais às da `main`, sem vai e volta na ida e volta igual à ida | passou |
| TAM-37 | grid-layout.test (varredura); Chromium sem sobreposição e sem sair das 12 colunas | passou |
| TAM-38, TAM-20 | grid-layout.test, grid-drag.test; Chromium: setas, foco no widget movido | passou |
| TAM-39 | Chromium 1920, 1280 e 1024, mouse e toque: sem rolagem lateral | passou |
| TAM-40 | grid-drag.test (inclui pilha à esquerda, novo); Chromium: M ao lado de dois P, arrastando e pelas setas o M, o P de cima e o de baixo | passou |
| TAM-02, TAM-16 | Chromium: botões P, M e G depois de uma troca; nenhuma consulta nova; página, zoom e nós do DOM mantidos no arrasto | passou |

Os 2 testes de TAM-36 da 9ª rodada passam; com o `grid-layout.ts` de 7ddea5e, 10 testes de TAM-36 e TAM-40 falham.

Observações (não bloqueiam):

- Vazio depois da troca em arranjo sem pilha limpa, ou quando sobra espaço fora da faixa dos dois: aceito pela sessão principal.
- Voltar o ponteiro num arrasto vertical restaura o arranjo; na `main` a troca ficava. É o que pede TAM-35.
- Esc não cancela o arrasto e `touchcancel` deixa a sombra presa até o próximo toque, como na `main`.

A 9ª rodada (7ddea5e) devolveu a mudança: o arrasto vertical voltava atrás em 5 linhas e, em 8 ou 9, deixava o widget no meio da coluna. Corrigido em 5b25bdb.

---

## Rodadas 1 a 8 (2026-12-24, código a30e3d2, APROVADO NOS TESTES)

## Comandos

| Comando | Resultado |
| ------- | --------- |
| `pnpm lint`, `pnpm build`, `pnpm typecheck`, `pnpm migrations:check` | passou |
| `contracts` test | passou, 131 |
| `web` test | passou, 752 |
| `api` test, sem integração | passou, 653 |
| Integração | não verificado (sem Docker; fica para o CI) |

Node local 22 (o projeto pede 24). Chromium via Playwright contra o Vite com API e tiles falsos. O MCP foi exercitado com cliente MCP real contra a API em teste (PGlite e banco de origem falso).

## Critérios

`WS` = `WidgetSizes.test.tsx`, `WD` = `WidgetDensity.test.tsx`.

| ID | Prova | Resultado |
| -- | ----- | --------- |
| TAM-01 | WS; DashboardGrid.test | passou |
| TAM-02 | widget-size.spec, grid-layout.test, WS; Chromium (8 trocas sem sobreposição, mapa P/M/G) | passou |
| TAM-03 | WS, DashboardGrid.test | passou |
| TAM-04 | WS (1200, 700, 390 px); Chromium (1280, 1024, 768, 390) | passou |
| TAM-05 | widget-size.spec | passou |
| TAM-06 | widget-size.spec, WD (279/280, 239/240, 639/640) | passou |
| TAM-07 | WD, density.test | passou |
| TAM-08 | WD, density.test | passou |
| TAM-09 | WD, density.test; Chromium (14 lojas em P, M, G; "Outros" não filtra) | passou |
| TAM-10 | WD, density.test; Chromium | passou |
| TAM-11 a TAM-14 | WD, density.test; capturas | passou |
| TAM-15 | WD, MapView.test; Chromium | passou |
| TAM-16 | WD, WS | passou |
| TAM-17 | WS, grid-layout.test; Chromium 390 e 768 | passou |
| TAM-18 | WS, grid-layout.test; Chromium 1024 (grade de 736) | passou |
| TAM-19 | WS (salvar, alargar, entrar em edição); Chromium (6 transições) | passou |
| TAM-20 | WS, grid-layout.test, grid-layout.ties.test; Chromium (empate de linha, foco mantido) | passou |
| TAM-21 | WS; Chromium com toque emulado: gesto no título não rola e move como o mouse | passou (sem aparelho real) |
| TAM-22 | WS; Chromium | passou |
| TAM-23 | WD; capturas | passou |
| TAM-24 | WD, density.test, chart-data.test, x-axis.test; Chromium | passou |
| TAM-25 | widget-placement.spec, resolve-actions.spec | passou |
| TAM-26 | dashboard-tools.spec (leitura e resposta de edição, medida livre) | passou |
| TAM-27 | widget-sizing.spec (inclui `size` inválido) | passou |
| TAM-28 | widget-sizing.spec; dashboard-tools.spec (conflito na 3ª operação não grava nada) | passou |
| TAM-29 | widget-sizing.spec, dashboard-tools.spec; descartável: mesma aba e outra aba com 5x3 | passou |
| TAM-30 | widget-sizing.spec (coluna 12 para P, M, G; sobreposição; criar e redimensionar por ref) | passou |
| TAM-31 | dashboard-tools.spec; texto conferido contra a matriz | passou (ver observações) |
| TAM-32 | widget-size-refusals.spec | passou |
| TAM-33 | widget-size-refusals.spec | passou |

## Outras verificações no Chromium (sem teste automatizado)

- Matriz P/M/G em 1280, 768 e 390, claro e escuro, visualização e edição: sem sobreposição de cards nem rolagem horizontal.
- Rolar a página com o dedo no corpo do card: rola em KPI, área, pizza e mapa P. Lista e tabela rolam por dentro; mapa M/G arrasta o mapa.
- CSV em P, M e G leva todas as linhas e colunas (tabela, pizza, lista); PNG sai no tamanho do card, inclusive do mapa.
- Clique para filtrar em P e M: filtra em lista, barras, pizza, radial, mapa e tabela; radar só em M (P não tem rótulos). Linha e área: ver a 8ª rodada.
- Mapa com pontos em quatro continentes: todos dentro do quadro na carga inicial em P, M e G. Trocas G/M/P nos dois sentidos reenquadram.
- Setas para cima e para baixo: cerca de 90 mil movimentos aleatórios (teste descartável) sem sobreposição, sem seta sem efeito e sem pular além do vizinho.

## Testes existentes alterados

- AssistantDashboard CHAT-02: 816 px ainda prova que o painel não estreita a grade. Sem perda.
- CrossFilterRows XFL-02/04: mesmas asserções em G. Desde 6154770, seis testes cobrem lista, tabela e barras em P e M; com o clique deslocado uma linha (mutação temporária), os seis falham. Os demais tipos em P e M foram conferidos só no Chromium.

## 4ª rodada (8d781c5)

- Barras horizontais em P, M e G, claro e escuro, incluindo M de layout que cai em P (4x4 em edição a 1024; 6x4 em 300 px): uma barra por categoria e clique na linha certa. Passou.
- Aviso da pizza em G com linhas nulas: passou (teste).
- Varredura no Chromium: 288 casos (opções de mapeamento, P/M/G; dados normais, uma linha, nulos, zeros e negativos), contando formas desenhadas. Única divergência: radar com uma linha só não mostra nada, como na `main`.
- A mesma varredura com o componente de a3823ec acusa o defeito das barras horizontais (11 casos).

### Falha (TAM-24)

Widget M ou G, barras horizontais, categorias com mais de 11 caracteres (ex.: "Loja do Centro Histórico"). Esperado: começo do nome e reticências. Obtido: o começo sai cortado pela borda ("oja do Ce…"), de 2 a 19 px. Na `main`, nomes com várias palavras quebravam em linhas. Provável: `CartesianChartView.tsx`, `MAX_TICK.y = 11` contra `width={72}` do `YAxis`. No radar M a 390 px os rótulos laterais também são cortados (até 19 px; na `main`, até 109 px).

## 5ª rodada (d086109)

- Eixo Y e radar, M e G, 1280 e 390, claro e escuro, nomes com frase, sem espaço e com letras largas: nada sai do SVG e a dica traz o nome inteiro. A falha da 4ª rodada está corrigida.
- Clique nos 6 rótulos do radar a 1280 e 390: filtra pelo nome inteiro. PNG sai com o mesmo corte da tela. Redimensionar e trocar P/M/G recalcula.
- **Falha (TAM-24)**: linha ou área G a 1280 com alguma categoria de mais de 16 caracteres: o último rótulo do eixo X vira só "…" (mesmo "Sul" ou "WW"). Em 8d781c5 aparecia o nome, passando da borda (até 42 px). Provável: `CategoryTick.tsx`, `labelRoom` com âncora no meio dá `2 * (largura - x)`, quase zero no último ponto.
- Menor: o rótulo de baixo do radar encosta no vértice da grade; o `dy` saiu do tick. Provável: `PolarChartViews.tsx`, `axisTick`.
- Já existia em 8d781c5: no eixo X, letras largas fazem rótulos vizinhos se sobreporem (o intervalo conta caracteres).

## 8ª rodada (a30e3d2)

- Clique do mouse em linha e área, com o ponteiro parado sobre o ponto antes (Chromium, todos os pontos; uma série, várias e empilhada; P, M e G; 1280 e 390): filtra o valor do ponto e o segundo clique desfaz; destaque e Enter filtram como antes; sem "Ao clicar", nada é clicável. Corrige o defeito que as rodadas 1 a 7 não viram: o clique automático não esperava o ponto ativo aparecer.
- P: nenhum ponto cortado, inclusive o menor, o primeiro e o último; capturas em claro e escuro.
- Radial em G: aviso só com categorias válidas (testes TAM-10 em `WD`).
- Eixo X em M e G (datas, meses, departamentos a 1280): sem sobreposição nem corte.

## 7ª rodada (4012fca)

- Eixo X, varredura de 5040 cards (linha, área e barras; M e G; 1440, 1280, 1024, 768 e 390; 1 a 60 categorias): nada fora do SVG, nenhum rótulo só com "…", nenhuma sobreposição, folga sempre de 4 px ou mais e nenhum rótulo pulado que caberia com essa folga. As duas falhas da 6ª rodada estão corrigidas.
- Casos nomeados (datas, meses, departamentos, UFs) a 1280 e 390, claro e escuro: capturas sem corte nem aperto; tooltip no primeiro e no último ponto; clique em barra filtra; PNG igual à tela. Com rótulos de ponta muito largos (letras `W`, 390 px), o traçado chega a 55% da largura do card.
- Eixo Y horizontal e radar (120 casos) e barras horizontais: sem regressão.
- Matriz P/M/G em edição e toque: não repetidos nesta rodada.
- MCP: TAM-32 e TAM-33 pela suíte `api`; os demais campos desconhecidos continuam ignorados.

## 6ª rodada (0dcbd1d)

### Rótulos

- 120 casos (eixo Y, radar e eixo X de barras, linha e área; M e G; 1280 e 390; claro e escuro): nada fora do SVG, nenhum rótulo só com "…", dica certa. Radar com folga no rótulo de baixo; clique nos 6 rótulos filtra certo. Os dois testes da 5ª rodada passam.
- Varredura de 864 casos (2 a 31 categorias; meses, datas, UFs e nomes), comparada com d086109 e `main`, achou duas regressões de 06a946b:
  1. **Sobreposição no último rótulo de linha e área, a 1280**: o rótulo encostado na borda anda para dentro e cobre o anterior. 5 datas em M: 6 px ("04/04/202605/05/2026"); 9 datas em M: 5 px; "Departamento 0..7" em G: 6 px; 12 meses por extenso em G: 1 px. Provável: `density.ts` (`placeLabel`) sem que `tickInterval` considere o deslocamento.
  2. **Rótulos comuns pulados**: em 22 casos aparecem menos rótulos que em d086109, onde havia 9 px ou mais de folga. 12 meses em M a 1280: 6 em vez de 12, sem "dez" (na `main`, 12); UFs em G: 14 de 27 em vez de 27; datas em G: 6 de 11 em vez de 11; UFs a 390: 5 de 9 em vez de 9. Provável: `chart-data.ts`, `tickInterval`, que soma os 16 px de folga à medida real quando ela passa de 7 px por letra. Teste: `TAM-24 doze meses de três letras...` (falha).

### Merge e MCP

- `origin/main` (588251e) está contida no HEAD; o diff de `.specs/STATE.md` só acrescenta AD-152 e AD-153.
- Recusados sem gravar: `size` inválido, conflito com `w`/`h`, fora da coluna 12, x ou y negativo, sobreposição, versão velha, quem só vê, sem acesso, Visualizador; `create_dashboard` recusado não deixa dashboard. Não há modo de simulação.
- Layouts criados pelo MCP abrem no web a 1280, 768 e 390 com o botão certo marcado, sem sobreposição nem corte.

## Ajustes do revisor (6154770)

| Item | Prova | Resultado |
| ---- | ----- | --------- |
| "Outros" em M e G com `--foreground` | Chromium, claro e escuro; contraste com o card 13,9 e 14,1 (antes 1,2); "Resto" em P continua `--muted` | passou |
| Anel de foco de P/M/G | Chromium, Tab, botão ativo e inativos, claro e escuro | passou |
| "Use as setas para mover" | WS (`aria-describedby`, id único, nome inalterado; ausente em visualização e abaixo de 560 px); falha sem o commit | passou |
| Clique para filtrar em P e M | CrossFilterRows (6 testes) | passou |

Matriz P/M/G em edição repetida em 1280, 768 e 390, claro e escuro: sem sobreposição nem rolagem horizontal.

## Falhas da 1ª rodada, corrigidas em 7dce4ae

1. Mapa fora do quadro ao ir para Pequeno (TAM-02, TAM-15).
2. Percentuais contraditórios na pizza (TAM-09). A regra nova está na spec, como ajuste pós-aprovação confirmado pelo usuário ("Manter fatia Outros"). Os testes de pizza em `WD` seguem essa regra.
3. Seta para baixo pulando dois widgets (TAM-20).

## Observações (não bloqueiam)

- Enter filtra, mas o foco vai para o `body` quando o widget recarrega, e um segundo Enter não desfaz sem voltar ao ponto. Igual em barras e em ad98500.
- A 390 px, o ponteiro na borda exata do traçado pode não abrir o tooltip do último ponto; o clique filtra. Igual em ad98500.
- A 768 px de janela a grade mede 480 px: vale o arranjo de celular, sem arrasto. Está de acordo com TAM-17.
- Aumentar um P para M pode empurrar um vizinho grande várias linhas para baixo (sem sobrepor).
- O radial em P destaca o maior item de todas as linhas, que o G (12 primeiras) pode não listar. Segue a matriz.
- A fatia "Outros" agora se distingue, mas quando é grande (70% ou 88%) chama mais atenção que as séries: quase branca no escuro, quase preta no claro. Escolha visual.

# Tamanhos de Widget - Verificação

**Data**: 2026-12-24 (testador, 2ª rodada) | **Código**: 7dce4ae | **Veredito**: APROVADO NOS TESTES

## Comandos

| Comando | Resultado |
| ------- | --------- |
| `pnpm lint` | passou |
| `pnpm typecheck` | passou |
| `contracts` test | passou, 131 |
| `web` test | passou, 674 |
| `api` test (1ª rodada, fd6b4dc; 7dce4ae não toca a API) | passou, 539 |
| `api` `widget-placement` (com o teste novo) | passou, 6 |
| Integração | não verificado (sem Docker; fica para o CI) |

Node local 22 (o projeto pede 24). Chromium via Playwright contra o Vite com API e tiles falsos; a API real não subiu.
Os testes novos de componente contra c858ccc (sem a feature): 35 falharam na 1ª rodada; os que passaram são guardas de regressão. Os testes das três falhas também falham contra fd6b4dc.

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
| TAM-24 | WD, density.test; capturas | passou |
| TAM-25 | widget-placement.spec, resolve-actions.spec | passou |

## Outras verificações no Chromium (sem teste automatizado)

- Matriz P/M/G em 1280, 768 e 390, claro e escuro, visualização e edição: sem sobreposição de cards nem rolagem horizontal.
- Rolar a página com o dedo no corpo do card: rola em KPI, área, pizza e mapa P. Lista e tabela rolam por dentro; mapa M/G arrasta o mapa.
- CSV em P, M e G leva todas as linhas e colunas (tabela, pizza, lista); PNG sai no tamanho do card, inclusive do mapa.
- Clique para filtrar em P e M: filtra em lista, barras, linha, área, pizza, radial, mapa e tabela; radar só em M (P não tem rótulos).
- Mapa com pontos em quatro continentes: todos dentro do quadro na carga inicial em P, M e G. Trocas G/M/P nos dois sentidos reenquadram.
- Setas para cima e para baixo: cerca de 90 mil movimentos aleatórios (teste descartável) sem sobreposição, sem seta sem efeito e sem pular além do vizinho.

## Testes existentes alterados

- AssistantDashboard CHAT-02: 816 px ainda prova que o painel não estreita a grade. Sem perda.
- CrossFilterRows XFL-02/04: mesmas asserções, mas em jsdom o clique agora só é coberto em G. P e M foram conferidos só no Chromium.

## Falhas da 1ª rodada, corrigidas em 7dce4ae

1. Mapa fora do quadro ao ir para Pequeno (TAM-02, TAM-15).
2. Percentuais contraditórios na pizza (TAM-09). A regra nova está na spec, como ajuste pós-aprovação decidido pela sessão principal, não pelo usuário. Os testes de pizza em `WD` seguem essa regra.
3. Seta para baixo pulando dois widgets (TAM-20).

## Observações (não bloqueiam)

- Em M e G o último rótulo do eixo X ("dez") sai cortado, sem reticências. Margem e intervalo não mudaram nesta feature; não comparado na `main`.
- A 768 px de janela a grade mede 480 px: vale o arranjo de celular, sem arrasto. Está de acordo com TAM-17.
- Aumentar um P para M pode empurrar um vizinho grande várias linhas para baixo (sem sobrepor).
- O radial em P destaca o maior item de todas as linhas, que o G (12 primeiras) pode não listar. Segue a matriz.
- A fatia "Outros" tem pouco contraste no tema escuro (cor `--muted`).

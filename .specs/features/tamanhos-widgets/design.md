# Tamanhos de Widget Design

**Spec**: `.specs/features/tamanhos-widgets/spec.md`
**Status**: Approved (2026-12-24)
**Mockup**: `.specs/features/tamanhos-widgets/mockup.html` (o mapa é um substituto esquemático; no produto continua o Leaflet)

## Arquitetura

Só o web e as regras de posição da API. Sem mudança de contrato, banco ou consulta: o tamanho é derivado de `w` e `h`, então dashboards salvos continuam válidos.

| Peça | Mudança |
| ---- | ------- |
| `packages/contracts` (`widget-size.ts`, novo) | `WIDGET_SIZES`, `sizeOfLayout`, `densityFor(size, box)`, puras; usadas por web e API |
| `DashboardGrid.tsx` | `resizeConfig.enabled: false`; rearranjo das faixas < 560 e 560–899 |
| `draft.ts` | `setWidgetSize`; `NEW_WIDGET_SIZE` = 6×4 |
| `WidgetCard.tsx` | Botões P/M/G no cabeçalho (edição); mede o card com `ResizeObserver` e passa `density`; setas no título |
| `WidgetVisualization.tsx` e vistas | Recebem `density`; o corte de dados é função pura em `mapping/`, testável sem DOM |
| `widget-placement.ts`, `resolve-actions.ts`, `assistant-prompt.ts` | Arredondam para os três tamanhos |

Sem medida (jsdom), `density` é o tamanho do layout.

## Tela

- Cabeçalho do card em edição: título (corta com reticências), grupo P/M/G, menu atual. Em P sobram cerca de 80 px de título.
- Redimensionar: troca `w` e `h`, ajusta `x` e a compactação vertical empurra os vizinhos.
- Cores e raios: tokens de `theme.css`; séries em `--chart-1..5`, sempre com legenda ou rótulo.

## Arrasto com troca de lado (TAM-34 a TAM-39, 2026-12-27)

- `dragItem` (`grid-layout.ts`) calcula o arranjo sempre a partir do de antes do arrasto. Sem troca, percorre as células da origem ao destino, como a biblioteca faz. Uma pilha ao lado de um widget alto entra na troca como um bloco.
- `useSwapDrag.ts`: compactador com `allowOverlap` (a biblioteca só move o arrastado) que chama `dragItem`; corrige a sombra em `onDrag`; limita o arrastado à grade pela `positionStrategy`.

## Testes existentes que mudam de expectativa

Os de alça de redimensionamento (`DashboardGrid`/edição) e de widget novo 4×4 (`draft.test.ts`), além dos de posição da IA. Trocar a expectativa sem afrouxar asserções, registrado em AD-152 (como em AD-041).

## Decisões

- AD-152: três tamanhos fixos substituem o redimensionamento livre (refina AD-011 e AD-046).
- AD-153: conteúdo = menor entre o tamanho do layout e o que cabe no card.

## Riscos

- As cores de gráfico do tema atual reprovam no validador de paleta (claridade, croma, separação entre `--chart-4` e `--chart-5`; contraste baixo no claro). É anterior a esta feature e fica fora dela.

# Estilo das Abas Design

**Spec**: `.specs/features/estilo-abas/spec.md`
**Status**: Rascunho; estilo B (Pasta) escolhido em 2026-12-30, aguardando aprovação da spec
**Mockup**: `.specs/features/estilo-abas/mockup.html` (widgets ilustrativos; os do produto não mudam)

## Arquitetura

Só o web. Sem banco, API ou contrato.

| Peça | Mudança |
| ---- | ------- |
| `DashboardTabsBar.tsx` | Novo desenho; ações na aba ativa; nome editável no lugar; sai o `DropdownMenu` e o uso de `GroupNameDialog` |
| `DashboardTabsBar.tsx` (`TabsEdit`) | Continua com `onAdd`, `onRename`, `onRemove`; nova prop `onStartEdit`, presente só com permissão e fora da edição |
| `DashboardPage.tsx` | Põe a moldura em volta do `DashboardGrid`, colada à barra (hoje há `gap-4` entre os dois); liga `onStartEdit` ao mesmo caminho do botão "Editar"; escolhe a aba ativa depois de excluir |
| `draft.ts` | Função pura `tabAfterRemoval(tabs, removedId)` (ABA-12) |
| `MESSAGES` | Textos novos |

A validação do nome reaproveita o schema de nome curto (1 a 40) que `GroupNameDialog` já usa.

## Acessibilidade

Botões de ação não podem ser filhos de `role="tablist"`. O contêiner visual fica sem papel, e um `tablist` lista as abas por `aria-owns`; lápis e lixeira ficam fora dele na árvore acessível.

Delete e F2 agem só com o foco na aba, nunca com o foco no campo do nome.

## Testes existentes que mudam de expectativa

`DashboardTabsEdit.test.tsx`: TAB-04, TAB-05 e TAB-06 abrem hoje "Menu da aba"; passam a usar lápis e lixeira, com as mesmas asserções de resultado.

## Decisão a registrar na aprovação

- Abas em pasta com moldura, ações visíveis na aba ativa e renomear no próprio lugar. Próximo número livre de `AD-*` em `.specs/STATE.md`.

## Riscos

- Tirar o foco confirma o nome (ABA-07), mas clicar em "Cancelar" também tira o foco. O `pointerdown` de "Cancelar" precisa ser tratado antes do `blur`.
- A moldura tira 26 px da grade (18 px no celular). Uma janela em que a grade mede hoje de 560 a 585 px passa a empilhar os widgets, e de 900 a 925 px passa ao arranjo de tablet. Só a exibição muda.
- A aba ativa cobre a borda da moldura com 1 px de sobreposição. A barra rola na horizontal, e `overflow-x` também corta na vertical: a sobreposição fica no contêiner de fora, não na aba.
- `main` tem um leve gradiente no topo; a moldura usa a cor lisa `--background`, para a aba e o conteúdo terem o mesmo fundo.

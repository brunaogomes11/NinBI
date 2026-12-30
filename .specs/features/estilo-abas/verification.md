# Estilo das Abas Verification

**Data**: 2026-12-30

- **Automático**: `DashboardTabsEdit.test.tsx` cobre ABA-04 a ABA-13 e ABA-15 a ABA-17; TAB-03 a TAB-06 seguem provados, agora com lápis e lixeira no lugar do menu.
- **Navegador** (Chromium, API e PostgreSQL reais): medidas da aba ativa (42 px) e inativa (36 px), aba ligada à moldura, 11 abas com a ativa inteira à vista, 390 px sem rolagem horizontal da página, temas escuro e claro, sem erro no console.
- **Defeito achado e corrigido**: a aba ativa em edição aparecia partida em duas.
- **Não verificado**: arrastar um widget por cima da moldura e a exportação PNG (ABA-23) no navegador. A exportação captura só o cartão do widget, que fica dentro da moldura.
- **Defeito achado na revisão do PR #4 e corrigido**: ao renomear e clicar direto em outra aba ou em "Nova aba", o clique se perdia, porque a barra encolhia antes de o botão do mouse ser solto. Provado no navegador com `mouse.down` e `mouse.up` separados por 80 ms, inclusive clicando em "Salvar".
- **Defeito achado na segunda revisão e corrigido**: sair do campo com Tab, passando por "Confirmar nome" e "Cancelar", não gravava o nome. Provado no navegador, salvando pelo teclado em seguida.

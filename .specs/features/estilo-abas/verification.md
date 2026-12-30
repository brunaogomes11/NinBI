# Estilo das Abas Verification

**Data**: 2026-12-30

- **Automático**: `DashboardTabsEdit.test.tsx` cobre ABA-04 a ABA-13 e ABA-15 a ABA-17; TAB-03 a TAB-06 seguem provados, agora com lápis e lixeira no lugar do menu.
- **Navegador** (Chromium, API e PostgreSQL reais): medidas da aba ativa (42 px) e inativa (36 px), aba ligada à moldura, 11 abas com a ativa inteira à vista, 390 px sem rolagem horizontal da página, temas escuro e claro, sem erro no console.
- **Defeito achado e corrigido**: a aba ativa em edição aparecia partida em duas.
- **Não verificado**: arrastar um widget por cima da moldura e a exportação PNG (ABA-23) no navegador. A exportação captura só o cartão do widget, que fica dentro da moldura.

# Menu dos Dashboards Verification

**Data**: 2026-12-30

- **Automático**: `SidebarIcons.test.tsx` (web) e `dashboard-icon.spec.ts` (API) cobrem MENU-03 a MENU-21, MENU-24 e MENU-25, inclusive 403, 404 e 400 da rota do ícone.
- **Navegador** (Chromium, API e PostgreSQL reais): 256 e 72 px, itens de 44 px, dica, lista lateral do grupo, troca de ícone mantida após recarregar, zero consultas novas ao recolher (MENU-22), menu de celular em 390 px, temas escuro e claro, sem erro no console.
- **Defeito achado e corrigido**: a dica de um item ficava presa quando a lista de um grupo abria.
- **Não verificado**: a transição com `prefers-reduced-motion` no navegador; a regra está no CSS.
- **Defeito achado na revisão do PR #4 e corrigido**: trocar o ícone pela página antes de o menu carregar cancelava a carga e deixava os esqueletos. Provado no navegador com a resposta atrasada.

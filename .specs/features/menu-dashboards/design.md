# Menu dos Dashboards Design

**Spec**: `.specs/features/menu-dashboards/spec.md`
**Status**: Rascunho, aguardando aprovação
**Mockup**: `.specs/features/menu-dashboards/mockup.html` (arrastar, criar, renomear e excluir já existem no produto e não funcionam no mockup)

## Dados

Uma migração: `dashboards.icon varchar(40)`, nula. Dashboards existentes ficam sem ícone.

O ícone do grupo vai no próprio nó, dentro do documento de `sidebar_layouts`: `{ type: 'group', id, name, icon?, items }`. Documentos antigos, sem o campo, continuam válidos.

`SidebarDto` devolve em cada dashboard `icon: SidebarIcon | null` e `canChangeIcon: boolean`.

**Rota nova:** `PUT /api/dashboards/:id/icon`, corpo `{ icon: SidebarIcon | null }`. Usa `assert(user, id, 'share')`, que já significa dono ou Admin e já nega ao Visualizador. Não incrementa `version`: trocar o ícone não pode derrubar a edição aberta de outra pessoa. O `PUT` do dashboard ignora o ícone.

O Admin não tem na sidebar os dashboards dos outros (AD-042). Para eles, "Trocar ícone" fica no menu da página do dashboard.

## Peças

| Peça | Mudança |
| ---- | ------- |
| `packages/contracts` (`sidebar-icons.ts`, novo) | `SIDEBAR_ICONS` (lista fechada com o nome em português) e o tipo `SidebarIcon` |
| `packages/contracts/dashboards.ts` | `icon` opcional no grupo de `sidebarLayoutSchema`; `icon` e `canChangeIcon` no DTO; schema da rota nova |
| `sidebar.service.ts` | `assemble` lê `icon` com o nome e calcula `canChangeIcon` |
| `dashboards.controller.ts`, `dashboards.service.ts` | Rota e gravação do ícone |
| `DashboardPage.tsx` | "Trocar ícone" no menu da página, para dono e Admin |
| `sidebar/layout.ts` | `setGroupIcon(layout, id, icon)`, pura; `toLayoutInput` leva o ícone do grupo |
| `SidebarDashboards.tsx` | Item retangular com ícone e "…"; versão recolhida; lista lateral do grupo com o `DropdownMenu` atual |
| `IconPickerDialog.tsx` (novo) | Busca e grade de ícones |
| `Sidebar.tsx`, `ThemeToggle.tsx`, `BrandMark.tsx` | Estado recolhido e versões compactas |
| `components/ui/tooltip.tsx` (novo) | Componente do shadcn sobre o `radix-ui` já instalado |
| `theme.css` (`.ocean-nav`) | 256 e 72 px; a gravura de ondas do rodapé some no recolhido |

O estado recolhido fica em `localStorage['ninbi-sidebar-rail']`. A chave `ninbi-sidebar-collapsed` já é dos grupos e não pode ser reaproveitada.

A grade já mede a largura com `ResizeObserver`. A quantidade de conteúdo do widget pode mudar ao recolher o menu (AD-153), sem nova consulta (TAM-16).

## Ícones

`chart-column` Barras, `chart-line` Linha, `chart-pie` Pizza, `gauge` Indicador, `trending-up` Crescimento, `target` Meta, `wallet` Carteira, `circle-dollar-sign` Dinheiro, `credit-card` Cartão, `receipt` Recibo, `percent` Percentual, `landmark` Banco, `shopping-cart` Carrinho, `store` Loja, `tag` Etiqueta, `handshake` Parceria, `megaphone` Marketing, `mail` E-mail, `phone` Telefone, `headset` Atendimento, `truck` Entrega, `package` Pacote, `warehouse` Armazém, `map-pin` Local, `globe` Mundo, `factory` Fábrica, `wrench` Manutenção, `hard-hat` Obra, `users` Pessoas, `user` Pessoa, `briefcase` Trabalho, `graduation-cap` Educação, `heart-pulse` Saúde, `calendar` Calendário, `clock` Relógio, `clipboard-list` Tarefas, `shield` Segurança, `database` Dados, `star` Estrela, `lightbulb` Ideia.

Todos existem na versão instalada de `lucide-react` (1.73.0). Importar um a um, para não levar a biblioteca inteira ao navegador.

## Testes existentes que mudam de expectativa

- `GroupDialogs.test.tsx`: o botão "Ações do grupo <nome>" passa a "Ações de <nome>".
- Asserções exatas do corpo do `PUT /api/sidebar` e do DTO, nos testes de sidebar do web e da API, ganham os campos novos.

## Decisões a registrar na aprovação

- Ícone do dashboard é do dashboard, trocado pelo dono ou pelo Admin; ícone do grupo é de cada usuário. Refina AD-013 e AD-042.
- Sidebar recolhível, com o estado no navegador.

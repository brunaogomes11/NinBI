# Menu dos Dashboards Design

**Spec**: `.specs/features/menu-dashboards/spec.md`
**Status**: Rascunho, aguardando aprovação
**Mockup**: `.specs/features/menu-dashboards/mockup.html` (arrastar, criar, renomear e excluir já existem no produto e não funcionam no mockup)

## Dados

Sem migração. O documento de `sidebar_layouts.layout` ganha um mapa opcional, ao lado de `items`:

```ts
{ items: [...], icons?: Record<string /* id do dashboard ou grupo */, SidebarIcon> }
```

O mapa fica fora dos nós porque os itens de "Compartilhados comigo" não estão em `items`: guardar o ícone no nó tiraria o dashboard da seção (AD-051, MENU-09).

`SidebarDto` devolve `icon: SidebarIcon | null` em cada nó. `toLayoutInput` monta `icons` a partir de `items` e de `shared`.

## Peças

| Peça | Mudança |
| ---- | ------- |
| `packages/contracts` (`sidebar-icons.ts`, novo) | `SIDEBAR_ICONS` (lista fechada com o nome em português) e o tipo `SidebarIcon` |
| `packages/contracts/dashboards.ts` | `icons` em `sidebarLayoutSchema`; `icon` nos nós do DTO |
| `sidebar.service.ts` | `prune` também limpa `icons`; `assemble` preenche `icon`; o `GET` regrava quando sobra ícone órfão, não só quando sobra id |
| `sidebar/layout.ts` | `setIcon(layout, id, icon)`, pura; `toLayoutInput` leva os ícones |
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

## Se a resposta à pergunta 1 for "do dashboard"

O ícone vira uma coluna em `dashboards` (com migração), entra no `PUT` do dashboard e no rascunho, e só os grupos continuam no documento da sidebar. MENU-05, 09, 10 e 12 mudam.

## Testes existentes que mudam de expectativa

- `GroupDialogs.test.tsx`: o botão "Ações do grupo <nome>" passa a "Ações de <nome>".
- Asserções exatas do corpo do `PUT /api/sidebar` e do DTO, nos testes de sidebar do web e da API, ganham `icons` e `icon`.

## Decisões a registrar na aprovação

- Ícone por usuário em `icons`, fora dos nós. Refina AD-013 e AD-042.
- Sidebar recolhível, com o estado no navegador.

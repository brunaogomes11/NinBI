import { z } from 'zod'

/** Ícones do menu (nomes do Lucide) e o nome em português de cada um, na ordem da janela de escolha. */
export const SIDEBAR_ICON_LABELS = {
  'chart-column': 'Barras',
  'chart-line': 'Linha',
  'chart-pie': 'Pizza',
  gauge: 'Indicador',
  'trending-up': 'Crescimento',
  target: 'Meta',
  wallet: 'Carteira',
  'circle-dollar-sign': 'Dinheiro',
  'credit-card': 'Cartão',
  receipt: 'Recibo',
  percent: 'Percentual',
  landmark: 'Banco',
  'shopping-cart': 'Carrinho',
  store: 'Loja',
  tag: 'Etiqueta',
  handshake: 'Parceria',
  megaphone: 'Marketing',
  mail: 'E-mail',
  phone: 'Telefone',
  headset: 'Atendimento',
  truck: 'Entrega',
  package: 'Pacote',
  warehouse: 'Armazém',
  'map-pin': 'Local',
  globe: 'Mundo',
  factory: 'Fábrica',
  wrench: 'Manutenção',
  'hard-hat': 'Obra',
  users: 'Pessoas',
  user: 'Pessoa',
  briefcase: 'Trabalho',
  'graduation-cap': 'Educação',
  'heart-pulse': 'Saúde',
  calendar: 'Calendário',
  clock: 'Relógio',
  'clipboard-list': 'Tarefas',
  shield: 'Segurança',
  database: 'Dados',
  star: 'Estrela',
  lightbulb: 'Ideia',
} as const

export type SidebarIcon = keyof typeof SIDEBAR_ICON_LABELS

export const SIDEBAR_ICONS = Object.keys(SIDEBAR_ICON_LABELS) as [
  SidebarIcon,
  ...SidebarIcon[],
]

export const sidebarIconSchema = z.enum(SIDEBAR_ICONS)

/** Corpo de `PUT /api/dashboards/:id/icon`; nulo volta às iniciais. */
export const dashboardIconSchema = z.object({
  icon: sidebarIconSchema.nullable(),
})
export type DashboardIconInput = z.infer<typeof dashboardIconSchema>

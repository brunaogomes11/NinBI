import { z } from 'zod'
import { REFRESH_INTERVALS } from './filters'
import { WIDGET_VISUALIZATIONS } from './widget-config'
import { WIDGET_SIZES, type WidgetSize } from './widget-size'

/** Máximo de operações por chamada de `edit_dashboard` (AD-144). */
export const MAX_DASHBOARD_OPERATIONS = 50

/** Id existente ou `ref` declarada por uma operação anterior da mesma chamada. */
const target = z.string().min(1).max(64)
const ref = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_-]{0,31}$/)
  .optional()
const name = z.string().max(200)
/** w e h são opcionais: a medida pode vir em `size` ou ficar a do widget. */
const layout = z.object({
  x: z.number().int(),
  y: z.number().int(),
  w: z.number().int().optional(),
  h: z.number().int().optional(),
  /** Só para recusar com mensagem: `size` vai na operação (TAM-33). */
  size: z.unknown().optional(),
})
const size = z.enum(Object.keys(WIDGET_SIZES) as [WidgetSize, ...WidgetSize[]])
const config = z.record(z.string(), z.unknown())
const query = z.string().max(20_000)

export const dashboardOperationSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('rename_dashboard'), name }),
  z.object({
    type: z.literal('set_refresh_interval'),
    seconds: z
      .number()
      .int()
      .refine((s) => (REFRESH_INTERVALS as readonly number[]).includes(s)),
  }),
  z.object({
    type: z.literal('set_connection'),
    connectionId: z.uuid().nullable(),
  }),
  z.object({ type: z.literal('create_tab'), ref, name }),
  z.object({ type: z.literal('rename_tab'), tabId: target, name }),
  z.object({ type: z.literal('remove_tab'), tabId: target }),
  z.object({
    type: z.literal('create_widget'),
    ref,
    tabId: target,
    title: name,
    query,
    visualization: z.enum(WIDGET_VISUALIZATIONS),
    config: config.optional(),
    size: size.optional(),
    layout: layout.optional(),
  }),
  z.object({
    type: z.literal('update_widget'),
    widgetId: target,
    title: name.optional(),
    query: query.optional(),
    visualization: z.enum(WIDGET_VISUALIZATIONS).optional(),
    config: config.optional(),
    // Só para recusar com mensagem: medida e posição são do move_widget (TAM-32).
    size: z.unknown().optional(),
    layout: z.unknown().optional(),
  }),
  z.object({
    type: z.literal('move_widget'),
    widgetId: target,
    tabId: target.optional(),
    size: size.optional(),
    layout: layout.optional(),
  }),
  z.object({ type: z.literal('remove_widget'), widgetId: target }),
  z.object({
    type: z.literal('create_filter'),
    ref,
    label: name,
    parameter: z.string().max(64),
    filterType: z.string(),
    options: z.unknown().optional(),
    defaultValue: z.unknown().optional(),
  }),
  z.object({
    type: z.literal('update_filter'),
    filterId: target,
    label: name.optional(),
    parameter: z.string().max(64).optional(),
    filterType: z.string().optional(),
    options: z.unknown().optional(),
    defaultValue: z.unknown().optional(),
  }),
  z.object({ type: z.literal('remove_filter'), filterId: target }),
])

export type DashboardOperation = z.infer<typeof dashboardOperationSchema>

export const dashboardOperationsSchema = z
  .array(dashboardOperationSchema)
  .min(1)
  .max(MAX_DASHBOARD_OPERATIONS)

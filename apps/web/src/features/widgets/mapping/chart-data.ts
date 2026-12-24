import {
  MESSAGES,
  type QueryResultDto,
  type ResultValue,
  type WidgetMapping,
} from '@ninbi/contracts'
import { formatValue } from '@/lib/format'
import { columnIndex, toNumber } from './columns'

export type Built<T> =
  | { ok: true; data: T; notice?: string }
  | { ok: false; reason: 'empty' }
  | { ok: false; reason: 'error'; message: string }

export const MAX_CATEGORIES = 12

export interface ColumnRole {
  column: string
  numeric: boolean
}

/** Coluna mapeada que não existe (VIZ-12) ou em papel numérico sem números (VIZ-13). */
export function checkColumns(
  result: QueryResultDto,
  roles: ColumnRole[],
): Built<never> | null {
  for (const { column, numeric } of roles) {
    const index = columnIndex(result, column)
    if (index === -1) {
      return {
        ok: false,
        reason: 'error',
        message: MESSAGES.mappingColumnMissing(column),
      }
    }
    if (
      numeric &&
      !result.rows.some((row) => toNumber(row[index] ?? null) !== null)
    ) {
      return {
        ok: false,
        reason: 'error',
        message: MESSAGES.columnWithoutNumbers(column),
      }
    }
  }
  return null
}

const cell = (result: QueryResultDto, row: ResultValue[], name: string) =>
  row[columnIndex(result, name)] ?? null

export type CartesianPoint = {
  x: ResultValue
  xLabel: string
  [seriesKey: `s${number}`]: number | null
}

export function buildCartesian(
  result: QueryResultDto,
  mapping: Pick<WidgetMapping['AREA'], 'x' | 'series'>,
): Built<CartesianPoint[]> {
  if (result.rows.length === 0) return { ok: false, reason: 'empty' }
  const failure = checkColumns(result, [
    { column: mapping.x, numeric: false },
    ...mapping.series.map((column) => ({ column, numeric: true })),
  ])
  if (failure) return failure
  const data = result.rows.map((row) => {
    const x = cell(result, row, mapping.x)
    const point: CartesianPoint = { x, xLabel: formatValue(x) }
    mapping.series.forEach((name, i) => {
      point[`s${i}`] = toNumber(cell(result, row, name))
    })
    return point
  })
  return { ok: true, data }
}

export interface CategoryItem {
  key: string
  label: string
  value: number
}

function cutNotice(total: number, limit = MAX_CATEGORIES): string | undefined {
  return total > limit ? MESSAGES.categoriesCut(limit, total) : undefined
}

interface CollectedCategory {
  rowIndex: number
  label: string
  value: number
}

function collectCategories(
  result: QueryResultDto,
  mapping: { category: string; value: string },
  visualization: 'PIE' | 'RADIAL',
  limit: number,
): CollectedCategory[] {
  const items: CollectedCategory[] = []
  result.rows.slice(0, limit).forEach((row, rowIndex) => {
    const value = toNumber(cell(result, row, mapping.value))
    if (value === null) return
    if (visualization === 'PIE' && value < 0) return
    items.push({
      rowIndex,
      label: formatValue(cell(result, row, mapping.category)),
      value,
    })
  })
  return items
}

/** A linha do resultado de cada item de `buildCategories`, na mesma ordem. */
export function categoryRows(
  result: QueryResultDto,
  mapping: { category: string; value: string },
  visualization: 'PIE' | 'RADIAL',
  limit = MAX_CATEGORIES,
): number[] {
  return collectCategories(result, mapping, visualization, limit).map(
    (item) => item.rowIndex,
  )
}

export function buildCategories(
  result: QueryResultDto,
  mapping: { category: string; value: string },
  visualization: 'PIE' | 'RADIAL',
  limit = MAX_CATEGORIES,
): Built<CategoryItem[]> {
  if (result.rows.length === 0) return { ok: false, reason: 'empty' }
  const failure = checkColumns(result, [
    { column: mapping.category, numeric: false },
    { column: mapping.value, numeric: true },
  ])
  if (failure) return failure
  const items = collectCategories(result, mapping, visualization, limit)
  const drawable =
    visualization === 'PIE'
      ? items.some((item) => item.value > 0)
      : items.length > 0
  if (!drawable) return { ok: false, reason: 'empty' }
  return {
    ok: true,
    data: items.map(({ label, value }, i) => ({ key: `c${i}`, label, value })),
    notice: cutNotice(result.rows.length, limit),
  }
}

export type RadarPoint = {
  axis: string
  [seriesKey: `s${number}`]: number | null
}

export function buildRadar(
  result: QueryResultDto,
  mapping: WidgetMapping['RADAR'],
): Built<RadarPoint[]> {
  if (result.rows.length === 0) return { ok: false, reason: 'empty' }
  const failure = checkColumns(result, [
    { column: mapping.axis, numeric: false },
    ...mapping.series.map((column) => ({ column, numeric: true })),
  ])
  if (failure) return failure
  const data = result.rows.slice(0, MAX_CATEGORIES).map((row) => {
    const point: RadarPoint = {
      axis: formatValue(cell(result, row, mapping.axis)),
    }
    mapping.series.forEach((name, i) => {
      point[`s${i}`] = toNumber(cell(result, row, name))
    })
    return point
  })
  return { ok: true, data, notice: cutNotice(result.rows.length) }
}

const PALETTE_SIZE = 5

export function seriesColor(index: number): string {
  return `var(--chart-${(index % PALETTE_SIZE) + 1})`
}

export type ChartSeriesConfig = Record<string, { label: string; color: string }>

/** Chaves seguras (`s0..`, ou `c0..` nas categorias): o shadcn as usa como variável CSS. */
export function buildChartConfig(
  labels: string[],
  prefix: 's' | 'c' = 's',
): ChartSeriesConfig {
  return Object.fromEntries(
    labels.map((label, i) => [
      `${prefix}${i}`,
      { label, color: seriesColor(i) },
    ]),
  )
}

const CHAR_WIDTH_PX = 7
const LABEL_PADDING_PX = 16
const LABEL_GAP_PX = 4

/** Se, mostrando um rótulo a cada `step`, os vizinhos mostrados não se encostam. */
function fits(widths: number[], step: number, slot: number): boolean {
  return widths.every((width, i) => {
    if (i % step !== 0) return true
    const next = widths[i + step]
    return (
      next === undefined || (width + next) / 2 + LABEL_GAP_PX <= step * slot
    )
  })
}

/**
 * Menor `n` tal que um rótulo a cada `n + 1` cabe na largura sem sobreposição.
 * Com `measure`, cada par de vizinhos mostrados é conferido pela largura medida,
 * com os rótulos centrados em fatias iguais de `widthPx`; sem ela, vale a
 * estimativa por caractere.
 */
export function tickInterval(
  labels: string[],
  widthPx: number,
  measure?: (label: string) => number,
): number {
  if (labels.length === 0) return 0
  const longest = Math.max(...labels.map((label) => label.length))
  const estimate = CHAR_WIDTH_PX * longest + LABEL_PADDING_PX
  const widths = measure ? labels.map(measure) : []
  const room = (step: number) =>
    measure
      ? fits(widths, step, widthPx / labels.length)
      : Math.ceil(labels.length / step) * estimate <= widthPx
  let interval = 0
  while (interval < labels.length && !room(interval + 1)) interval += 1
  return interval
}

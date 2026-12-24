import { MESSAGES, type WidgetSize } from '@ninbi/contracts'
import type { CartesianPoint, CategoryItem } from './chart-data'

/** O que cada tamanho mostra de cada visualização (matriz tipo × tamanho). */

type Cartesian = 'AREA' | 'BAR' | 'LINE'

const SERIES_LIMIT = {
  cartesian: { P: 1, M: 3, G: Number.POSITIVE_INFINITY },
  radar: { P: 1, M: 2, G: Number.POSITIVE_INFINITY },
} as const

const BAR_LIMIT = { P: 6, M: 8, G: Number.POSITIVE_INFINITY } as const

/** As séries desenhadas e o aviso das que ficaram de fora (só em M: P mostra só a primeira). */
export function cutSeries(
  series: string[],
  kind: keyof typeof SERIES_LIMIT,
  density: WidgetSize,
): { series: string[]; notice?: string } {
  const shown = series.slice(0, SERIES_LIMIT[kind][density])
  return {
    series: shown,
    notice:
      density === 'M' && shown.length < series.length
        ? MESSAGES.seriesCut(shown.length, series.length)
        : undefined,
  }
}

function categoryNotice(
  shown: number,
  total: number,
  density: WidgetSize,
): string | undefined {
  if (shown >= total) return undefined
  return density === 'P'
    ? MESSAGES.moreCategories(total - shown)
    : MESSAGES.categoriesCut(shown, total)
}

// SPEC_DEVIATION: a célula de barras da matriz só cita o aviso de categorias, mas o M
// também corta em 3 séries; o aviso de séries aparece para não omitir dados em silêncio.
export function cartesianCut(
  visualization: Cartesian,
  data: CartesianPoint[],
  series: string[],
  density: WidgetSize,
): { data: CartesianPoint[]; series: string[]; notices: string[] } {
  const cut = cutSeries(series, 'cartesian', density)
  const rows =
    visualization === 'BAR' ? data.slice(0, BAR_LIMIT[density]) : data
  return {
    data: rows,
    series: cut.series,
    notices: [
      cut.notice,
      categoryNotice(rows.length, data.length, density),
    ].filter((notice): notice is string => notice !== undefined),
  }
}

/** O número em destaque do P: o último valor (área, linha) ou o maior (barras) da 1ª série. */
export function headline(
  visualization: Cartesian,
  data: CartesianPoint[],
): { value: number; label: string } | null {
  let chosen: { value: number; label: string } | null = null
  for (const point of data) {
    const value = point.s0
    if (value === null || value === undefined) continue
    if (visualization !== 'BAR' || !chosen || value > chosen.value) {
      chosen = { value, label: point.xLabel }
    }
  }
  return chosen
}

export interface Slice {
  label: string
  value: number
  /** Posição do item em `data`; `null` no agregado ("Outros", "Resto"), que não filtra. */
  index: number | null
}

const PIE_LARGEST = { P: 1, M: 4 } as const

function withRest(kept: Slice[], rest: Slice[], label: string): Slice[] {
  if (rest.length === 0) return kept
  const value = rest.reduce((sum, slice) => sum + slice.value, 0)
  return [...kept, { label, value, index: null }]
}

/**
 * P: o maior × o resto; M: os 4 maiores + "Outros"; G: os `large` primeiros como
 * vieram + "Outros". Em todos, a soma das fatias é o total, e a porcentagem de um
 * item é a mesma (TAM-09).
 */
export function pieSlices(
  data: CategoryItem[],
  density: WidgetSize,
  large = data.length,
): Slice[] {
  const slices = data.map(({ label, value }, index) => ({
    label,
    value,
    index: index as number | null,
  }))
  if (density === 'G') {
    return withRest(
      slices.slice(0, large),
      slices.slice(large),
      MESSAGES.pieOthers,
    )
  }
  const sorted = [...slices].sort((a, b) => b.value - a.value)
  const limit = PIE_LARGEST[density]
  return withRest(
    sorted.slice(0, limit),
    sorted.slice(limit),
    density === 'P' ? MESSAGES.pieRest : MESSAGES.pieOthers,
  )
}

export function percentOf(value: number, slices: Slice[]): string {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0)
  return `${total === 0 ? 0 : Math.round((value / total) * 100)}%`
}

/**
 * Quantas categorias o G lista (as válidas entre as `limit` primeiras linhas) e o aviso,
 * que só aparece se alguma categoria válida ficou de fora. `rows` são as linhas válidas.
 */
export function pieCut(
  rows: number[],
  limit: number,
  density: WidgetSize,
): { large: number; notice?: string } {
  const large = rows.filter((row) => row < limit).length
  return {
    large,
    notice:
      density === 'G' && large < rows.length
        ? MESSAGES.categoriesCut(large, rows.length)
        : undefined,
  }
}

const RADIAL_LIMIT = { P: 3, M: 5, G: Number.POSITIVE_INFINITY } as const

/** As primeiras barras do radial, o maior item de todos e o aviso dos que faltam. */
export function radialCut(data: CategoryItem[], density: WidgetSize) {
  const shown = data.slice(0, RADIAL_LIMIT[density])
  const largest = data.reduce<CategoryItem | undefined>(
    (best, item) => (!best || item.value > best.value ? item : best),
    undefined,
  )
  const hidden = data.length - shown.length
  return {
    shown,
    largest,
    more: hidden > 0 ? MESSAGES.moreItems(hidden) : undefined,
  }
}

const TABLE_COLUMNS = { P: 2, M: 4, G: Number.POSITIVE_INFINITY } as const
const PREVIEW_ROWS = 2

/** Colunas mostradas, linhas fixas do P (`null`: paginadas) e o aviso do que ficou de fora. */
export function tableCut(
  columnCount: number,
  rowCount: number,
  density: WidgetSize,
): { columns: number; rows: number | null; notice?: string } {
  const columns = Math.min(columnCount, TABLE_COLUMNS[density])
  if (density !== 'P') {
    return {
      columns,
      rows: null,
      notice:
        columns < columnCount
          ? MESSAGES.columnsCut(columns, columnCount)
          : undefined,
    }
  }
  const rows = Math.min(rowCount, PREVIEW_ROWS)
  const hidden = [
    rowCount > rows ? MESSAGES.moreRows(rowCount - rows) : null,
    columnCount > columns ? MESSAGES.moreColumns(columnCount - columns) : null,
  ].filter((part): part is string => part !== null)
  return { columns, rows, notice: hidden.join(' · ') || undefined }
}

const LIST_PREVIEW = 3

export function listCut(count: number, density: WidgetSize) {
  const shown = density === 'P' ? Math.min(count, LIST_PREVIEW) : count
  return {
    shown,
    values: density === 'G' ? 2 : 1,
    secondary: density !== 'P',
    more: shown < count ? MESSAGES.moreItems(count - shown) : undefined,
  }
}

/** Corta um rótulo de eixo com reticências; o texto inteiro vai na dica (TAM-24). */
export function shortLabel(label: string, max: number): string {
  return label.length > max ? `${label.slice(0, max - 1)}…` : label
}

export type TextMeasure = (text: string) => number

/**
 * O começo do rótulo com reticências, cortado até caber em `maxWidth` px (TAM-24).
 * Letras têm larguras diferentes: quem decide é o medidor, não a contagem.
 */
export function fitLabel(
  label: string,
  maxWidth: number,
  measure: TextMeasure,
): string {
  if (measure(label) <= maxWidth) return label
  const letters = Array.from(label)
  let kept = letters.length - 1
  const cut = () => `${letters.slice(0, kept).join('').trimEnd()}…`
  while (kept > 0 && measure(cut()) > maxWidth) kept -= 1
  return cut()
}

/** Folga entre o fim do texto e a borda, para o arredondamento do desenho. */
const EDGE = 2

export type LabelAnchor = 'start' | 'middle' | 'end' | 'inherit' | undefined

export interface LabelPlace {
  x: number
  anchor: LabelAnchor
  /** Largura que o texto pode ocupar sem sair do gráfico. */
  room: number
}

/**
 * Onde desenhar um rótulo de eixo. O centrado que passaria de uma borda encosta
 * nela (âncora no fim à direita, no começo à esquerda), sem perder o nome
 * (TAM-24); os demais cortam no espaço entre a âncora e a borda.
 */
export function placeLabel(
  x: number,
  anchor: LabelAnchor,
  textWidth: number,
  chartWidth: number,
): LabelPlace {
  if (anchor === 'end') return { x, anchor, room: x - EDGE }
  if (anchor !== 'middle') return { x, anchor, room: chartWidth - x - EDGE }
  const room = chartWidth - 2 * EDGE
  if (x + textWidth / 2 > chartWidth - EDGE) {
    return { x: chartWidth - EDGE, anchor: 'end', room }
  }
  if (x - textWidth / 2 < EDGE) return { x: EDGE, anchor: 'start', room }
  return { x, anchor, room }
}

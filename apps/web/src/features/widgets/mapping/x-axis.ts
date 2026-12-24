import { tickInterval } from './chart-data'

/** Largura do eixo Y dos gráficos em pé; é também o que sobra à esquerda do traçado. */
export const VALUE_AXIS_WIDTH = 56
/** Margem direita mínima do traçado. */
const MIN_RIGHT = 8
/** Teto da margem lateral, em px e em fração do gráfico, para não o espremer. */
const MAX_SIDE = 96
const MAX_SIDE_SHARE = 0.15
/** Folga entre o fim do rótulo e a borda. */
const EDGE = 2

export interface XAxisSpace {
  left: number
  right: number
  interval: number
}

export interface XAxisInput {
  /** Os rótulos como serão escritos (já no teto de caracteres). */
  labels: string[]
  chartWidth: number | null
  /** Barras: cada categoria ocupa uma faixa, e o rótulo fica no meio dela. */
  band: boolean
  measure: (label: string) => number
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.ceil(value)))

/**
 * Margens e intervalo do eixo X com todo rótulo centrado no próprio ponto
 * (TAM-24). Cada margem guarda meio rótulo da ponta, menos o que o eixo Y e o
 * recuo das barras já dão; conta a ponta mesmo que o intervalo a pule.
 */
export function xAxisSpace({
  labels,
  chartWidth,
  band,
  measure,
}: XAxisInput): XAxisSpace {
  const count = labels.length
  if (chartWidth === null || count === 0) {
    return { left: 0, right: MIN_RIGHT, interval: 0 }
  }
  const cap = Math.max(
    MIN_RIGHT,
    Math.min(MAX_SIDE, chartWidth * MAX_SIDE_SHARE),
  )
  // Fração do traçado entre a borda dele e o primeiro (ou último) ponto.
  const inset = band || count === 1 ? 1 / (2 * count) : 0
  const half = (label: string | undefined) => measure(label ?? '') / 2 + EDGE
  const plot = chartWidth - VALUE_AXIS_WIDTH
  const rightFor = (left: number) =>
    clamp(
      (half(labels.at(-1)) - (plot - left) * inset) / (1 - inset),
      MIN_RIGHT,
      cap,
    )
  const left = clamp(
    half(labels[0]) - VALUE_AXIS_WIDTH - (plot - rightFor(0)) * inset,
    0,
    cap,
  )
  const right = rightFor(left)
  // Na linha, o passo entre os pontos é o traçado dividido por `count - 1`.
  const stretch = band || count === 1 ? 1 : count / (count - 1)
  const interval = tickInterval(
    labels,
    (plot - left - right) * stretch,
    measure,
  )
  return { left, right, interval }
}

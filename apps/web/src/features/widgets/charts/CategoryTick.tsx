import { type SVGProps, useEffect, useState } from 'react'
import { fitLabel, labelRoom, shortLabel } from '../mapping/density'
import { measureText } from './measure-text'

export interface CategoryTickProps {
  x?: number | string
  y?: number | string
  cx?: number | string
  index?: number
  textAnchor?: 'start' | 'middle' | 'end' | 'inherit'
  payload?: { value?: string | number }
  /** Só o radar entrega: de que lado do ponto o rótulo fica. */
  verticalAnchor?: 'start' | 'middle' | 'end'
}

/** Folga entre o fim do texto e a borda, para o arredondamento do desenho. */
const EDGE = 2

/** O deslocamento que o Recharts aplica ao tick padrão do radar. */
const RADAR_DY = { start: '0.71em', middle: '0.355em', end: '0em' } as const

export interface TickLimits {
  /** Largura do gráfico; no radar ela sai do centro (`cx`). */
  chartWidth?: number
  maxChars?: number
}

/**
 * Rótulo de categoria que cabe até a borda do gráfico: cortado com reticências,
 * com o texto inteiro na dica (TAM-24). O Recharts entrega ao tick muitas props
 * próprias; só as de `attrs` vão para o `<text>`.
 */
export function TickLabel({
  x,
  y,
  cx,
  textAnchor,
  verticalAnchor,
  payload,
  chartWidth,
  maxChars,
  attrs,
}: CategoryTickProps & TickLimits & { attrs?: SVGProps<SVGTextElement> }) {
  const label = String(payload?.value ?? '')
  const width =
    chartWidth ?? (cx === undefined ? Number.POSITIVE_INFINITY : 2 * Number(cx))
  const shown = fitLabel(
    maxChars ? shortLabel(label, maxChars) : label,
    labelRoom(Number(x), textAnchor, width) - EDGE,
    measureText,
  )
  return (
    <text
      x={x}
      y={y}
      dy={verticalAnchor && RADAR_DY[verticalAnchor]}
      textAnchor={textAnchor}
      fill="var(--muted-foreground)"
      fontSize={12}
      {...attrs}
    >
      {shown !== label && <title>{label}</title>}
      {shown}
    </text>
  )
}

/** O tick dos eixos cartesianos; o do eixo Y ancora no fim e centraliza na linha. */
export function categoryTick(limits: TickLimits = {}) {
  return (props: CategoryTickProps) => (
    <TickLabel
      {...props}
      {...limits}
      attrs={{ dy: props.textAnchor === 'end' ? '0.35em' : '0.71em' }}
    />
  )
}

/** Redesenha quando a fonte termina de carregar: antes disso a medida é de outra fonte. */
export function useFontsReady(): void {
  const [, setReady] = useState(false)
  useEffect(() => {
    document.fonts?.ready.then(() => setReady(true))
  }, [])
}

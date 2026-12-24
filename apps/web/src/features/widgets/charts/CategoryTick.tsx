import { shortLabel } from '../mapping/density'

export interface CategoryTickProps {
  x?: number | string
  y?: number | string
  textAnchor?: 'start' | 'middle' | 'end' | 'inherit'
  payload?: { value?: string | number }
}

/** Rótulo de categoria cortado com reticências, com o texto inteiro na dica (TAM-24). */
export function categoryTick(max: number) {
  return ({ x, y, textAnchor, payload }: CategoryTickProps) => {
    const label = String(payload?.value ?? '')
    return (
      <text
        x={x}
        y={y}
        dy={textAnchor === 'end' ? '0.35em' : '0.71em'}
        textAnchor={textAnchor}
        fill="var(--muted-foreground)"
        fontSize={12}
      >
        <title>{label}</title>
        {shortLabel(label, max)}
      </text>
    )
  }
}

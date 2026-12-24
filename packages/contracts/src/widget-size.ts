import type { WidgetLayout } from './dashboards'

export type WidgetSize = 'P' | 'M' | 'G'

/** Os três tamanhos, em colunas × linhas da grade (AD-152). */
export const WIDGET_SIZES: Record<WidgetSize, { w: number; h: number }> = {
  P: { w: 3, h: 2 },
  M: { w: 6, h: 4 },
  G: { w: 12, h: 5 },
}

export const WIDGET_SIZE_ORDER: readonly WidgetSize[] = ['P', 'M', 'G']

/** O tamanho de um layout salvo, mesmo com medidas livres (TAM-05). */
export function sizeOfLayout({
  w,
  h,
}: Pick<WidgetLayout, 'w' | 'h'>): WidgetSize {
  if (w <= 3 || h <= 2) return 'P'
  return w >= 9 && h >= 5 ? 'G' : 'M'
}

/** O tamanho cujas medidas são exatamente as do layout; `null` numa medida livre. */
export function exactSize({
  w,
  h,
}: Pick<WidgetLayout, 'w' | 'h'>): WidgetSize | null {
  return (
    WIDGET_SIZE_ORDER.find(
      (size) => WIDGET_SIZES[size].w === w && WIDGET_SIZES[size].h === h,
    ) ?? null
  )
}

/** O tamanho mais próximo de uma largura pedida pela IA (TAM-25). */
export function sizeForWidth(w: number): WidgetSize {
  if (w <= 3) return 'P'
  return w >= 9 ? 'G' : 'M'
}

export interface Box {
  width: number
  height: number
}

/** O maior conteúdo que cabe num card medido. */
function fittingSize({ width, height }: Box): WidgetSize {
  if (width < 280 || height < 240) return 'P'
  return width < 640 ? 'M' : 'G'
}

/**
 * Quanto conteúdo o card mostra: o menor entre o tamanho do layout e o que cabe
 * (TAM-06, AD-153). Sem medida (card ainda sem tamanho), vale o tamanho do layout.
 */
export function densityFor(size: WidgetSize, box: Box | null): WidgetSize {
  if (!box || box.width <= 0 || box.height <= 0) return size
  const fits = fittingSize(box)
  return WIDGET_SIZE_ORDER.indexOf(fits) < WIDGET_SIZE_ORDER.indexOf(size)
    ? fits
    : size
}

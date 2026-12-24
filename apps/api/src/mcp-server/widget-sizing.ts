import {
  exactSize,
  sizeForWidth,
  WIDGET_SIZES,
  type WidgetLayoutDto,
  type WidgetSize,
} from '@ninbi/contracts'

export type WidgetBox = Pick<WidgetLayoutDto, 'w' | 'h'>

/** O que a IA pede de medida em `create_widget` e `move_widget`. */
export interface BoxRequest {
  size?: WidgetSize
  w?: number
  h?: number
}

/** "M (6x4)" ou "medida livre 4x4": como a medida aparece nas recusas. */
export function boxLabel(box: WidgetBox): string {
  const size = exactSize(box)
  const measure = `${box.w}x${box.h}`
  return size ? `${size} (${measure})` : `medida livre ${measure}`
}

/** O `size` e o w/h da mesma chamada têm de dizer a mesma coisa. */
export function sizeConflict({ size, w, h }: BoxRequest): string | null {
  if (!size) return null
  const box = WIDGET_SIZES[size]
  if ((w ?? box.w) === box.w && (h ?? box.h) === box.h) return null
  return `size ${size} é ${box.w}x${box.h}, mas o layout pede outra medida; informe só size ou w e h iguais a ele`
}

/**
 * A medida final (TAM-26 a TAM-29). Sem pedido, ou repetindo a atual, o widget
 * fica como está, mesmo com medida livre; o resto vira P, M ou G pela largura,
 * como no assistente (TAM-25). Widget novo sem pedido nasce M.
 */
export function requestedBox(
  { size, w, h }: BoxRequest,
  current: WidgetBox | null,
): WidgetBox {
  if (size) return { ...WIDGET_SIZES[size] }
  if (current && (w ?? current.w) === current.w) {
    if ((h ?? current.h) === current.h) return { w: current.w, h: current.h }
  }
  const width = w ?? current?.w ?? WIDGET_SIZES.M.w
  return { ...WIDGET_SIZES[sizeForWidth(width)] }
}

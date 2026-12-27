import { useMemo, useRef, useState } from 'react'
import {
  type Layout,
  type LayoutItem,
  setTransform,
  verticalCompactor,
} from 'react-grid-layout'
import { dragItem, type GridItem } from './grid-layout'

const toGridItem = ({ i, x, y, w, h }: LayoutItem): GridItem => ({
  id: i,
  x,
  y,
  w,
  h,
})

/**
 * O arrasto da grade com troca de lado (TAM-34). O react-grid-layout só move o
 * item arrastado (`allowOverlap`); o compactador monta o resto com `dragItem`.
 */
export function useSwapDrag(width: number) {
  const drag = useRef<{ id: string; origin: GridItem[] } | null>(null)
  const [, setPointerMoves] = useState(0)

  const compactor = useMemo(
    () => ({
      ...verticalCompactor,
      allowOverlap: true,
      compact(layout: Layout, cols: number): Layout {
        const current = drag.current
        const dragged = layout.find((item) => item.i === current?.id)
        if (!current || !dragged) return verticalCompactor.compact(layout, cols)
        const placed = new Map(
          dragItem(current.origin, current.id, dragged).map((item) => [
            item.id,
            { x: item.x, y: item.y },
          ]),
        )
        return layout.map((item) => ({
          ...item,
          ...placed.get(item.i),
          moved: false,
        }))
      },
    }),
    [],
  )

  // O widget arrastado não passa das bordas: a página não rola para o lado (TAM-39).
  const positionStrategy = useMemo(
    () => ({
      type: 'transform' as const,
      scale: 1,
      calcStyle: (position: Parameters<typeof setTransform>[0]) =>
        setTransform({
          ...position,
          left: Math.max(0, Math.min(position.left, width - position.width)),
        }),
    }),
    [width],
  )

  return {
    compactor,
    positionStrategy,
    onDragStart: (layout: Layout, item: LayoutItem | null) => {
      // Cópia: a biblioteca altera os itens do layout enquanto arrasta.
      if (item) drag.current = { id: item.i, origin: layout.map(toGridItem) }
    },
    onDrag: (
      _layout: Layout,
      _previous: LayoutItem | null,
      item: LayoutItem | null,
      shadow: LayoutItem | null,
    ) => {
      if (!drag.current || !item || !shadow) return
      // A sombra mostra onde o widget vai cair, não de onde ele veio.
      const target = dragItem(drag.current.origin, item.i, item).find(
        (placed) => placed.id === item.i,
      )
      if (target) Object.assign(shadow, { x: target.x, y: target.y })
      // Sem um novo render a biblioteca só move o widget quando ele muda de célula.
      setPointerMoves((moves) => moves + 1)
    },
    onDragStop: () => {
      drag.current = null
    },
  }
}

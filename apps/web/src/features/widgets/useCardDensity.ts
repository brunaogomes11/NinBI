import { type Box, densityFor, type WidgetSize } from '@ninbi/contracts'
import { type RefObject, useLayoutEffect, useState } from 'react'

/** Mede o card e devolve quanto conteúdo cabe nele, sem passar do tamanho do layout (TAM-06). */
export function useCardDensity(
  ref: RefObject<HTMLElement | null>,
  size: WidgetSize,
): WidgetSize {
  const [box, setBox] = useState<Box | null>(null)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () => {
      const { offsetWidth: width, offsetHeight: height } = element
      setBox((previous) =>
        previous?.width === width && previous.height === height
          ? previous
          : { width, height },
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])

  return densityFor(size, box)
}

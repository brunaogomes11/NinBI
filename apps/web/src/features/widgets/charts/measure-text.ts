/** Largura média usada onde não há canvas (jsdom). */
const CHAR_WIDTH_PX = 7

let context: CanvasRenderingContext2D | null | undefined

function canvasContext(): CanvasRenderingContext2D | null {
  if (context === undefined) {
    context =
      typeof CanvasRenderingContext2D === 'undefined'
        ? null
        : document.createElement('canvas').getContext('2d')
  }
  return context
}

/** Largura, em px, de um rótulo de eixo (12 px, a fonte da página). */
export function measureText(text: string): number {
  const canvas = canvasContext()
  if (!canvas) return Array.from(text).length * CHAR_WIDTH_PX
  canvas.font = `12px ${getComputedStyle(document.body).fontFamily}`
  return canvas.measureText(text).width
}

import { describe, expect, it } from 'vitest'
import {
  densityFor,
  exactSize,
  sizeForWidth,
  sizeOfLayout,
  WIDGET_SIZES,
} from './widget-size'

describe('tamanhos de widget', () => {
  it('TAM-02 os três tamanhos são 3×2, 6×4 e 12×5', () => {
    expect(WIDGET_SIZES).toEqual({
      P: { w: 3, h: 2 },
      M: { w: 6, h: 4 },
      G: { w: 12, h: 5 },
    })
  })

  it.each([
    [{ w: 3, h: 9 }, 'P'],
    [{ w: 12, h: 2 }, 'P'],
    [{ w: 4, h: 3 }, 'M'],
    [{ w: 9, h: 4 }, 'M'],
    [{ w: 8, h: 8 }, 'M'],
    [{ w: 9, h: 5 }, 'G'],
  ] as const)('TAM-05 layout %o é %s', (layout, size) => {
    expect(sizeOfLayout(layout)).toBe(size)
  })

  it('medida livre não marca nenhum tamanho', () => {
    expect(exactSize({ w: 6, h: 4 })).toBe('M')
    expect(exactSize({ w: 4, h: 4 })).toBeNull()
  })

  it.each([
    ['G', { width: 279, height: 500 }, 'P'],
    ['G', { width: 900, height: 239 }, 'P'],
    ['G', { width: 639, height: 240 }, 'M'],
    ['G', { width: 640, height: 240 }, 'G'],
    ['M', { width: 900, height: 500 }, 'M'],
    ['P', { width: 900, height: 500 }, 'P'],
    ['G', { width: 0, height: 0 }, 'G'],
    ['M', null, 'M'],
  ] as const)('TAM-06 tamanho %s em %o mostra %s', (size, box, density) => {
    expect(densityFor(size, box)).toBe(density)
  })

  it.each([
    [2, 'P'],
    [3, 'P'],
    [4, 'M'],
    [8, 'M'],
    [9, 'G'],
    [14, 'G'],
  ] as const)('TAM-25 largura %i vira %s', (w, size) => {
    expect(sizeForWidth(w)).toBe(size)
  })
})

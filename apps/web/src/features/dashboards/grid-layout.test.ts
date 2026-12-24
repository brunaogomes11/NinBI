import { describe, expect, it } from 'vitest'
import {
  displayLayout,
  type GridItem,
  gridTier,
  moveItem,
  resizeItem,
} from './grid-layout'

const item = (
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
): GridItem => ({ id, x, y, w, h })

const at = (items: GridItem[], id: string) => items.find((i) => i.id === id)

describe('posição na grade', () => {
  it('TAM-02 aumentar ajusta x e empurra o vizinho para baixo', () => {
    const items = [item('a', 0, 0, 6, 4), item('b', 6, 0, 6, 4)]
    const next = resizeItem(items, 'b', 'G')
    expect(at(next, 'b')).toEqual(item('b', 0, 0, 12, 5))
    expect(at(next, 'a')).toEqual(item('a', 0, 5, 6, 4))
  })

  it('TAM-02 diminuir sobe quem estava embaixo', () => {
    const items = [item('a', 0, 0, 12, 5), item('b', 0, 5, 6, 4)]
    const next = resizeItem(items, 'a', 'P')
    expect(at(next, 'a')).toEqual(item('a', 0, 0, 3, 2))
    expect(at(next, 'b')).toEqual(item('b', 0, 2, 6, 4))
  })

  it('TAM-20 esquerda e direita andam uma coluna, até a borda', () => {
    const items = [item('a', 0, 0, 6, 4)]
    expect(at(moveItem(items, 'a', 'right'), 'a')?.x).toBe(1)
    expect(moveItem(items, 'a', 'left')).toBe(items)
  })

  it('TAM-20 cima e baixo passam o vizinho, mesmo o mais alto', () => {
    const items = [item('a', 0, 0, 6, 2), item('b', 0, 2, 6, 5)]
    const down = moveItem(items, 'a', 'down')
    expect([at(down, 'b')?.y, at(down, 'a')?.y]).toEqual([0, 5])
    const up = moveItem(down, 'a', 'up')
    expect([at(up, 'a')?.y, at(up, 'b')?.y]).toEqual([0, 2])
  })

  // Empate de linha: o widget movido entra antes de quem começa em x menor.
  it('TAM-20 baixo passa só o vizinho, sem pular o widget seguinte', () => {
    const items = [
      item('a', 6, 0, 6, 4),
      item('b', 6, 4, 6, 4),
      item('c', 0, 8, 12, 5),
    ]
    expect(moveItem(items, 'a', 'down')).toEqual([
      item('a', 6, 4, 6, 4),
      item('b', 6, 0, 6, 4),
      item('c', 0, 8, 12, 5),
    ])
  })

  it.each([
    [559, true, 'phone'],
    [559, false, 'phone'],
    [560, false, 'tablet'],
    [899, false, 'tablet'],
    [899, true, 'wide'],
    [900, false, 'wide'],
  ] as const)('TAM-17/18 %i px (edição %s) é %s', (width, editing, tier) => {
    expect(gridTier(width, editing)).toBe(tier)
  })

  it('TAM-18 no tablet P ocupa meia linha e M e G a linha inteira', () => {
    const items = [
      item('m', 6, 2, 6, 4),
      item('p1', 0, 0, 3, 2),
      item('p2', 3, 0, 3, 2),
    ]
    expect(displayLayout(items, 'tablet')).toEqual([
      item('p1', 0, 0, 6, 2),
      item('p2', 6, 0, 6, 2),
      item('m', 0, 2, 12, 4),
    ])
    expect(displayLayout(items, 'phone').map((i) => [i.id, i.y, i.w])).toEqual([
      ['p1', 0, 12],
      ['p2', 2, 12],
      ['m', 4, 12],
    ])
    expect(displayLayout(items, 'wide')).toBe(items)
  })
})

import { describe, expect, it } from 'vitest'
import { moveItem } from './grid-layout'

describe('seta com widgets empatados na mesma linha', () => {
  it('TAM-20 cima passa só o vizinho quando outro começa em x menor', () => {
    const items = [
      { id: 'a', x: 6, y: 4, w: 6, h: 4 },
      { id: 'b', x: 6, y: 0, w: 6, h: 4 },
      { id: 'c', x: 0, y: 8, w: 12, h: 5 },
    ]
    expect(moveItem(items, 'a', 'up').map((i) => [i.id, i.y])).toEqual([
      ['a', 0],
      ['b', 4],
      ['c', 8],
    ])
  })
})

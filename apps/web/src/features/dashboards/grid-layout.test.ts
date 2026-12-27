import { describe, expect, it } from 'vitest'
import {
  displayLayout,
  dragItem,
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

const xs = (items: GridItem[]) => items.map(({ id, x, y }) => [id, x, y])

const overlapping = (items: GridItem[]) =>
  items.some((a, i) =>
    items
      .slice(i + 1)
      .some(
        (b) =>
          a.x < b.x + b.w &&
          b.x < a.x + a.w &&
          a.y < b.y + b.h &&
          b.y < a.y + a.h,
      ),
  )

function seeded(seed: number) {
  let state = seed
  return (n: number) => {
    state = (state * 48271) % 2147483647
    return state % n
  }
}

/** De 2 a 7 widgets de medidas livres, cada um posto pela própria grade. */
function randomGrid(random: (n: number) => number): GridItem[] {
  let items: GridItem[] = []
  const count = 2 + random(6)
  for (let n = 0; n < count; n += 1) {
    const w = 2 + random(random(3) === 0 ? 11 : 5)
    const added = item(`w${n}`, random(13 - w), 50, w, 2 + random(4))
    items = dragItem([...items, added], added.id, { x: added.x, y: 0 })
  }
  return items
}

const measures = (items: GridItem[]) => items.map(({ id, w, h }) => [id, w, h])

function expectSound(before: GridItem[], after: GridItem[], context: string) {
  expect(measures(after), context).toEqual(measures(before))
  expect(overlapping(after), context).toBe(false)
  const inside = after.every((i) => i.x >= 0 && i.y >= 0 && i.x + i.w <= 12)
  expect(inside, context).toBe(true)
}

describe('troca de lado', () => {
  const pair = [item('a', 0, 0, 6, 4), item('b', 6, 0, 6, 4)]

  it('TAM-34/35 mesma medida troca de posição só a partir da metade', () => {
    for (const x of [1, 2]) {
      expect(dragItem(pair, 'a', { x, y: 0 })).toEqual(pair)
    }
    for (const x of [3, 6]) {
      expect(xs(dragItem(pair, 'a', { x, y: 0 }))).toEqual([
        ['a', 6, 0],
        ['b', 0, 0],
      ])
    }
    expect(dragItem(pair, 'a', { x: 0, y: 0 })).toEqual(pair)
  })

  it('TAM-34 larguras diferentes invertem a ordem na mesma faixa', () => {
    const items = [item('p', 0, 0, 3, 2), item('m', 3, 0, 6, 4)]
    const swapped = [
      ['p', 6, 0],
      ['m', 0, 0],
    ]
    expect(xs(dragItem(items, 'p', { x: 3, y: 0 }))).toEqual(swapped)
    expect(xs(dragItem(items, 'm', { x: 1, y: 0 }))).toEqual(swapped)
    expect(dragItem(items, 'm', { x: 2, y: 0 })).toEqual(items)
  })

  it('TAM-34 com três ou mais, os do meio fecham a vaga', () => {
    const four = [0, 3, 6, 9].map((x, i) => item(`p${i}`, x, 0, 3, 2))
    expect(dragItem(four, 'p0', { x: 6, y: 0 }).map((i) => i.x)).toEqual([
      6, 0, 3, 9,
    ])
    const mixed = [
      item('p1', 0, 0, 3, 2),
      item('m', 3, 0, 6, 4),
      item('p2', 9, 0, 3, 2),
    ]
    expect(dragItem(mixed, 'p1', { x: 9, y: 0 }).map((i) => i.x)).toEqual([
      9, 0, 6,
    ])
  })

  it('TAM-36 outra linha e espaço vazio seguem o comportamento anterior', () => {
    expect(xs(dragItem(pair, 'a', { x: 6, y: 4 }))).toEqual([
      ['a', 6, 4],
      ['b', 6, 0],
    ])
    expect(xs(dragItem([pair[0]], 'a', { x: 5, y: 0 }))).toEqual([['a', 5, 0]])
  })

  const column = [0, 4, 8].map((y, i) => item('abc'[i], 0, y, 6, 4))
  const rowsOf = (items: GridItem[]) => items.map((i) => i.y)

  it('TAM-36 descer além do vizinho não desfaz a troca já feita', () => {
    for (const y of [4, 5, 6]) {
      expect(
        rowsOf(dragItem(column.slice(0, 2), 'a', { x: 0, y })),
        `y=${y}`,
      ).toEqual([4, 0])
    }
  })

  it('TAM-36 soltar no lugar do terceiro da coluna leva o widget ao fim', () => {
    expect(rowsOf(dragItem(column, 'a', { x: 0, y: 8 }))).toEqual([8, 0, 4])
  })

  it('TAM-36 sem troca que caiba, o vizinho é empurrado', () => {
    // `alto` atravessa a linha no lugar para onde a troca levaria `b`.
    const items = [
      item('topo', 0, 0, 3, 2),
      item('alto', 3, 0, 3, 6),
      item('a', 0, 2, 3, 2),
      item('b', 6, 2, 6, 2),
    ]
    const next = dragItem(items, 'a', { x: 9, y: 2 })
    expect(overlapping(next)).toBe(false)
    expect(at(next, 'b')?.x).toBe(6)
  })

  it('TAM-38 o teclado troca com o vizinho no caminho', () => {
    expect(xs(moveItem(pair, 'a', 'right'))).toEqual([
      ['a', 6, 0],
      ['b', 0, 0],
    ])
    expect(moveItem(moveItem(pair, 'a', 'right'), 'a', 'left')).toEqual(pair)
    const gap = [item('a', 0, 0, 3, 2), item('b', 4, 0, 3, 2)]
    expect(xs(moveItem(gap, 'a', 'right'))).toEqual([
      ['a', 1, 0],
      ['b', 4, 0],
    ])
  })

  it('TAM-37 varredura: nada se sobrepõe, some, muda de medida ou sai', () => {
    const random = seeded(7)
    for (let round = 0; round < 1500; round += 1) {
      const items = randomGrid(random)
      const id = `w${random(items.length)}`
      const current = items.find((i) => i.id === id) as GridItem
      // A grade nunca pede um destino além da borda.
      const x = random(13 - current.w)
      for (const next of [
        dragItem(items, id, { x, y: random(12) }),
        dragItem(items, id, { x, y: current.y }),
        moveItem(items, id, random(2) ? 'left' : 'right'),
      ]) {
        expectSound(items, next, JSON.stringify({ round, id, items, next }))
      }
    }
  })
})

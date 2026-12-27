import {
  type LayoutItem,
  moveElement,
  verticalCompactor,
} from 'react-grid-layout/core'
import { describe, expect, it } from 'vitest'
import { dragItem, type GridItem, moveItem } from './grid-layout'

const item = (
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
): GridItem => ({ id, x, y, w, h })

const places = (items: GridItem[]) =>
  Object.fromEntries(items.map(({ id, x, y }) => [id, `${x},${y}`]))

/** O que a grade sem a troca faz: um `moveElement` e uma compactação por evento. */
function libraryDrag(
  items: GridItem[],
  id: string,
  to: { x: number; y: number },
  eventsPerCell = 1,
) {
  let layout: LayoutItem[] = items.map(({ id: i, ...rest }) => ({ i, ...rest }))
  const from = items.find((i) => i.id === id) as GridItem
  const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y))
  for (let step = 1; step <= steps; step += 1) {
    const x = from.x + Math.round(((to.x - from.x) * step) / steps)
    const y = from.y + Math.round(((to.y - from.y) * step) / steps)
    for (let event = 0; event < eventsPerCell; event += 1) {
      const dragged = layout.find((i) => i.i === id) as LayoutItem
      const moved = moveElement(
        layout,
        dragged,
        x,
        y,
        true,
        false,
        'vertical',
        12,
      )
      layout = [...verticalCompactor.compact(moved, 12)]
    }
  }
  return places(layout.map(({ i, ...rest }) => ({ id: i, ...rest })))
}

/** Uma coluna de widgets 6x4, 6x2 ou 6x5, um embaixo do outro. */
function column(heights: number[]): GridItem[] {
  let y = 0
  return heights.map((h, index) => {
    const placed = item(`w${index}`, 0, y, 6, h)
    y += h
    return placed
  })
}

const HEIGHTS = [2, 4, 5]
const COLUMNS = HEIGHTS.flatMap((a) =>
  HEIGHTS.flatMap((b) => [[a, b], ...HEIGHTS.map((c) => [a, b, c])]),
)

describe('arrasto vertical', () => {
  it('TAM-36 é igual ao da grade célula a célula, de 0 a 12 linhas', () => {
    for (const heights of COLUMNS) {
      const items = column(heights)
      for (const { id, y } of items) {
        for (let rows = 0; rows <= 12; rows += 1) {
          const to = { x: 0, y: y + rows }
          const got = places(dragItem(items, id, to))
          for (const events of [1, 3]) {
            expect(got, `${heights} ${id} +${rows} (${events})`).toEqual(
              libraryDrag(items, id, to, events),
            )
          }
        }
      }
    }
  })
})

describe('widget alto ao lado de uma pilha', () => {
  const items = [
    item('m', 0, 0, 6, 4),
    item('p1', 6, 0, 3, 2),
    item('p2', 6, 2, 3, 2),
  ]
  const swapped = { m: '3,0', p1: '0,0', p2: '0,2' }

  it('TAM-40 arrastar o alto troca a pilha como um bloco', () => {
    expect(dragItem(items, 'm', { x: 1, y: 0 })).toEqual(items)
    for (const x of [2, 3, 6]) {
      expect(places(dragItem(items, 'm', { x, y: 0 }))).toEqual(swapped)
    }
  })

  it.each([
    ['p1', 0],
    ['p2', 2],
  ])('TAM-40 arrastar %s sobre o alto troca a pilha', (id, y) => {
    for (const x of [4, 5]) {
      expect(dragItem(items, id, { x, y })).toEqual(items)
    }
    for (const x of [3, 0]) {
      expect(places(dragItem(items, id, { x, y }))).toEqual(swapped)
    }
  })

  it('TAM-38/40 a seta move a pilha como um bloco', () => {
    for (const [id, key] of [
      ['m', 'right'],
      ['p1', 'left'],
      ['p2', 'left'],
    ] as const) {
      expect(places(moveItem(items, id, key))).toEqual(swapped)
    }
  })

  it.each([
    ['um item passa das linhas do alto', item('p2', 6, 2, 3, 3)],
    ['um item invade outra coluna', item('p2', 6, 2, 4, 2)],
  ])('TAM-40 sem bloco limpo (%s) troca o par da mesma linha', (_, p2) => {
    const uneven = [items[0], items[1], p2]
    expect(places(dragItem(uneven, 'm', { x: 3, y: 0 }))).toEqual({
      m: '3,0',
      p1: '0,0',
      p2: '6,4',
    })
  })
})

describe('par da mesma linha com algo embaixo', () => {
  it.each([
    [
      'vizinho mais alto',
      [item('a', 0, 0, 6, 4), item('b', 6, 0, 6, 5), item('c', 0, 4, 6, 4)],
      { a: '6,0', b: '0,0', c: '0,5' },
    ],
    [
      'algo que passa das linhas do M, embaixo do P',
      [item('a', 0, 0, 3, 2), item('b', 3, 0, 6, 4), item('c', 0, 2, 3, 3)],
      { a: '6,0', b: '0,0', c: '0,4' },
    ],
    [
      'o de baixo subiria no empurrão',
      [item('a', 1, 0, 3, 2), item('b', 8, 0, 3, 2), item('c', 0, 2, 6, 4)],
      { a: '8,0', b: '1,0', c: '0,2' },
    ],
  ])('TAM-34 %s: troca, e só o de baixo desce', (_, items, expected) => {
    const to = { x: Number(expected.a.split(',')[0]), y: 0 }
    const next = dragItem(items, 'a', to)
    expect(places(next)).toEqual(expected)
    expect(dragItem(items, 'a', to)).toEqual(next)
    expect(dragItem(items, 'a', { x: items[0].x, y: 0 })).toEqual(items)
  })

  it('TAM-38 a seta também troca quando o de baixo precisa descer', () => {
    const items = [
      item('a', 0, 0, 6, 4),
      item('b', 6, 0, 6, 5),
      item('c', 0, 4, 6, 4),
    ]
    expect(places(moveItem(items, 'a', 'right'))).toEqual({
      a: '6,0',
      b: '0,0',
      c: '0,5',
    })
  })
})

describe('pilha à esquerda do widget alto', () => {
  const items = [
    item('p1', 0, 0, 3, 2),
    item('p2', 0, 2, 3, 2),
    item('m', 3, 0, 6, 4),
    item('g', 0, 4, 12, 5),
  ]
  const swapped = { m: '0,0', p1: '6,0', p2: '6,2', g: '0,4' }

  it.each([
    ['m', { x: 0, y: 0 }],
    ['p1', { x: 6, y: 0 }],
    ['p2', { x: 6, y: 2 }],
  ])('TAM-40 arrastar %s troca a pilha em bloco', (id, to) => {
    const from = items.find((i) => i.id === id) as GridItem

    expect(places(dragItem(items, id, to))).toEqual(swapped)
    expect(dragItem(items, id, { x: from.x, y: from.y })).toEqual(items)
  })
})

describe('pilha que não entra na troca', () => {
  const items = [
    item('a', 0, 0, 6, 4),
    item('b', 6, 0, 3, 2),
    item('c', 6, 2, 3, 3),
    item('p1', 9, 0, 3, 2),
    item('p2', 9, 2, 3, 2),
  ]
  const expected = { a: '3,0', b: '0,0', c: '6,4', p1: '9,0', p2: '9,2' }

  it('TAM-34/38 não impede a troca, por arrasto nem por seta', () => {
    expect(places(dragItem(items, 'a', { x: 3, y: 0 }))).toEqual(expected)
    expect(places(moveItem(items, 'a', 'right'))).toEqual(expected)
  })

  it('TAM-34 um widget alto distante não transforma o arrastado em pilha', () => {
    const far = [
      item('a', 0, 0, 2, 2),
      item('b', 0, 2, 2, 2),
      item('c', 2, 0, 4, 2),
      item('d', 2, 2, 3, 2),
      item('alto', 9, 0, 2, 6),
    ]
    const next = places(dragItem(far, 'a', { x: 4, y: 0 }))
    expect([next.a, next.c, next.alto]).toEqual(['4,0', '0,0', '9,0'])
  })

  it('TAM-40 a pilha arrastada passa o alto e a pilha do outro lado', () => {
    const two = [
      item('p1', 0, 0, 3, 2),
      item('p2', 0, 2, 3, 2),
      item('alto', 3, 0, 6, 4),
      item('q1', 9, 0, 3, 2),
      item('q2', 9, 2, 3, 2),
    ]
    expect(places(dragItem(two, 'p1', { x: 9, y: 0 }))).toEqual({
      alto: '0,0',
      q1: '6,0',
      q2: '6,2',
      p1: '9,0',
      p2: '9,2',
    })
  })
})

/** Colunas lado a lado, cada uma um widget só, uma pilha limpa ou uma suja. */
function columns(random: (n: number) => number): GridItem[] {
  const items: GridItem[] = []
  const add = (x: number, y: number, w: number, h: number) =>
    items.push(item(`w${items.length}`, x, y, w, h))
  for (let x = 0; x <= 10; x += items.at(-1)?.w ?? 2) {
    const w = Math.min(12 - x, 2 + random(3))
    const kind = random(4)
    add(x, 0, w, kind === 0 ? 4 : 2)
    if (kind === 1) add(x, 2, w, 2)
    if (kind === 2) add(x, 2, w, 3)
  }
  return items
}

/** A dupla vizinha trocou e nenhum dos dois desceu? */
function swapped(before: GridItem[], after: GridItem[], a: string, b: string) {
  const find = (items: GridItem[], id: string) =>
    items.find((i) => i.id === id) as GridItem
  const [from, other] = [find(before, a), find(before, b)]
  const [to, moved] = [find(after, a), find(after, b)]
  return (
    moved.x === from.x &&
    to.x === from.x + other.w &&
    to.y === from.y &&
    moved.y === other.y
  )
}

describe('varredura de vizinhos da linha', () => {
  it('TAM-34/38 arrasto e seta sempre trocam, com pilhas mais adiante', () => {
    let state = 11
    const random = (n: number) => {
      state = (state * 48271) % 2147483647
      return state % n
    }
    for (let round = 0; round < 500; round += 1) {
      const items = columns(random)
      const top = items.filter((i) => i.y === 0).sort((a, b) => a.x - b.x)
      for (const [index, b] of top.slice(1).entries()) {
        const a = top[index]
        const context = `${a.id}>${b.id} ${JSON.stringify(items)}`
        const dragged = dragItem(items, a.id, { x: a.x + b.w, y: 0 })
        expect(swapped(items, dragged, a.id, b.id), context).toBe(true)
        const keyed = moveItem(items, a.id, 'right')
        expect(swapped(items, keyed, a.id, b.id), context).toBe(true)
      }
    }
  })
})

describe('troca mais distante recusada', () => {
  const items = [
    item('a', 0, 0, 6, 4),
    item('b', 6, 0, 3, 2),
    item('c', 6, 2, 3, 3),
    item('p1', 9, 0, 3, 2),
    item('p2', 9, 2, 3, 2),
  ]
  const mirrored = items.map((i) => ({ ...i, x: 12 - i.x - i.w }))

  it('TAM-34 vale a do vizinho alcançado antes, nos dois sentidos', () => {
    for (const x of [2, 4, 5, 6]) {
      expect(places(dragItem(items, 'a', { x, y: 0 })), `x=${x}`).toEqual({
        a: '3,0',
        b: '0,0',
        c: '6,4',
        p1: '9,0',
        p2: '9,2',
      })
      const left = 6 - x
      expect(
        places(dragItem(mirrored, 'a', { x: left, y: 0 })),
        `x=${left}`,
      ).toEqual({ a: '3,0', b: '9,0', c: '3,4', p1: '0,0', p2: '0,2' })
    }
  })
})

/** Todo destino em que o widget `a` passa de dois ou mais vizinhos da linha. */
function farDrags(top: GridItem[], a: GridItem): number[] {
  const passedAt = (x: number) =>
    top.filter((o) => {
      const middle = o.x + o.w / 2
      return x > a.x ? o.x > a.x && x + a.w >= middle : o.x < a.x && x <= middle
    }).length
  return Array.from({ length: 13 - a.w }, (_, x) => x).filter(
    (x) => x !== a.x && passedAt(x) > 1,
  )
}

describe('varredura de arrastos por cima de vários vizinhos', () => {
  it('TAM-34 nunca empurra um widget da linha', () => {
    let state = 11
    const random = (n: number) => {
      state = (state * 48271) % 2147483647
      return state % n
    }
    let drags = 0
    for (let round = 0; round < 500; round += 1) {
      const items = columns(random)
      const top = items.filter((i) => i.y === 0).sort((a, b) => a.x - b.x)
      for (const a of top) {
        for (const x of farDrags(top, a)) {
          const next = places(dragItem(items, a.id, { x, y: 0 }))
          const context = `${a.id}->${x} ${JSON.stringify(items)}`
          for (const { id } of top) {
            expect(next[id].endsWith(',0'), context).toBe(true)
          }
          drags += 1
        }
      }
    }
    expect(drags).toBeGreaterThan(1000)
  })
})

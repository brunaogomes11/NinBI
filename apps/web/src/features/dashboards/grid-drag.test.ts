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

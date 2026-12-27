import {
  GRID_COLUMNS,
  sizeOfLayout,
  WIDGET_SIZES,
  type WidgetLayout,
  type WidgetSize,
} from '@ninbi/contracts'
import { moveElement, verticalCompactor } from 'react-grid-layout/core'

export type GridItem = WidgetLayout & { id: string }

export type MoveDirection = 'left' | 'right' | 'up' | 'down'

export type GridTier = 'phone' | 'tablet' | 'wide'

const PHONE_WIDTH = 560
const TABLET_WIDTH = 900

/** Qual arranjo a grade mostra: o salvo (`wide`) ou um rearranjo de exibição (TAM-17, TAM-18). */
export function gridTier(width: number, editing: boolean): GridTier {
  if (width <= 0) return 'wide'
  if (width < PHONE_WIDTH) return 'phone'
  return width < TABLET_WIDTH && !editing ? 'tablet' : 'wide'
}

const byPosition = (a: WidgetLayout, b: WidgetLayout) => a.y - b.y || a.x - b.x

const overlaps = (a: WidgetLayout, b: WidgetLayout) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

const hitsAny = (item: WidgetLayout, placed: WidgetLayout[]) =>
  placed.some((other) => overlaps(item, other))

/** Sobe o item enquanto houver espaço e o desce enquanto sobrepuser outro. */
function settle(item: GridItem, placed: GridItem[]): GridItem {
  let y = item.y
  while (y > 0 && !hitsAny({ ...item, y: y - 1 }, placed)) y -= 1
  while (hitsAny({ ...item, y }, placed)) y += 1
  return { ...item, y }
}

/**
 * Compactação vertical; o item `pinned` fica onde está e os outros se ajeitam em volta.
 * `first` entra antes de quem estiver na mesma linha, mesmo com `x` maior.
 */
function compact(
  items: GridItem[],
  pinned?: GridItem,
  first?: string,
): GridItem[] {
  const placed: GridItem[] = pinned ? [pinned] : []
  const order = [...items].sort(
    (a, b) =>
      a.y - b.y || Number(b.id === first) - Number(a.id === first) || a.x - b.x,
  )
  for (const item of order) {
    if (item.id !== pinned?.id) placed.push(settle(item, placed))
  }
  return placed
}

/** Os itens na ordem de entrada, com o fixado no lugar e sem sobreposição nem buracos. */
function arrange(items: GridItem[], pinned: GridItem): GridItem[] {
  const settled = new Map(
    compact(compact(items, pinned)).map((item) => [item.id, item]),
  )
  return items.map((item) => settled.get(item.id) ?? item)
}

/** Troca a medida de um widget; os vizinhos descem, sem sobreposição (TAM-02). */
export function resizeItem(
  items: GridItem[],
  id: string,
  size: WidgetSize,
): GridItem[] {
  const current = items.find((item) => item.id === id)
  if (!current) return items
  const { w, h } = WIDGET_SIZES[size]
  return arrange(items, {
    ...current,
    w,
    h,
    x: Math.min(current.x, GRID_COLUMNS - w),
  })
}

const sharesColumns = (a: WidgetLayout, b: WidgetLayout) =>
  a.x < b.x + b.w && b.x < a.x + a.w

/** A linha para onde o item vai ao passar o vizinho de cima ou de baixo. */
function rowPastNeighbour(
  items: GridItem[],
  current: GridItem,
  direction: 'up' | 'down',
): number | null {
  const column = items.filter(
    (item) => item.id !== current.id && sharesColumns(item, current),
  )
  if (direction === 'up') {
    const above = column.filter((item) => item.y < current.y)
    return above.length === 0 ? null : Math.max(...above.map((item) => item.y))
  }
  const below = column
    .filter((item) => item.y >= current.y + current.h)
    .sort(byPosition)[0]
  return below ? below.y + below.h : null
}

/** Vizinhos de mesmo `y` do lado para onde se vai, do mais perto ao mais longe. */
function rowNeighbours(
  items: GridItem[],
  current: GridItem,
  toRight: boolean,
): GridItem[] {
  return items
    .filter(
      (item) =>
        item.id !== current.id &&
        item.y === current.y &&
        (toRight
          ? item.x >= current.x + current.w
          : item.x + item.w <= current.x),
    )
    .sort((a, b) => (toRight ? a.x - b.x : b.x - a.x))
}

const toLayout = (items: GridItem[]) =>
  items.map(({ id, ...item }) => ({ i: id, ...item }))

/** Compacta como a grade e devolve os itens na ordem de entrada. */
function compactLikeGrid(
  items: GridItem[],
  layout = toLayout(items),
): GridItem[] {
  const placed = new Map(
    verticalCompactor
      .compact(layout, GRID_COLUMNS)
      .map(({ i, x, y }) => [i, { x, y }]),
  )
  return items.map((item) => ({ ...item, ...placed.get(item.id) }))
}

/** Põe `moved` na linha e compacta; `null` se um widget de cima atravessa o lugar. */
function fitRow(items: GridItem[], moved: GridItem[]): GridItem[] | null {
  const byId = new Map(moved.map((item) => [item.id, item]))
  const blocked = items.some(
    (other) =>
      !byId.has(other.id) &&
      moved.some((item) => other.y < item.y && overlaps(item, other)),
  )
  if (blocked) return null
  return compactLikeGrid(items.map((item) => byId.get(item.id) ?? item))
}

/**
 * Leva `current` à posição de `target`, na mesma linha: quem está entre os dois
 * desliza para a vaga. A faixa ocupada e os espaços entre eles não mudam.
 */
function swapInRow(
  items: GridItem[],
  current: GridItem,
  target: GridItem,
): GridItem[] | null {
  const from = Math.min(current.x, target.x)
  const to = Math.max(current.x, target.x)
  const segment = items
    .filter((item) => item.y === current.y && item.x >= from && item.x <= to)
    .sort((a, b) => a.x - b.x)
  const others = segment.filter((item) => item.id !== current.id)
  const order =
    target.x > current.x ? [...others, current] : [current, ...others]
  let x = from
  const moved = order.map((item, index) => {
    const placed = { ...item, x }
    const next = segment[index + 1]
    const gap = next ? next.x - segment[index].x - segment[index].w : 0
    x += item.w + gap
    return placed
  })
  return fitRow(items, moved)
}

/**
 * Os widgets da coluna de `top` nas linhas de `tall`, quando são dois ou mais e
 * nada passa dessas linhas nem invade outra coluna.
 */
function pileBeside(
  items: GridItem[],
  top: GridItem,
  tall: GridItem,
): GridItem[] | null {
  const box = { x: top.x, w: top.w, y: tall.y, h: tall.h }
  const inside = items.filter(
    (item) => item.id !== tall.id && overlaps(item, box),
  )
  const clean = inside.every(
    (item) =>
      item.x === top.x &&
      item.w === top.w &&
      item.y >= tall.y &&
      item.y + item.h <= tall.y + tall.h,
  )
  return clean && inside.length > 1 ? inside : null
}

interface Pile {
  /** O widget que representa a pilha enquanto ela se move como um bloco. */
  id: string
  block: GridItem
  members: GridItem[]
}

/** O vizinho imediato daquele lado, quando as linhas dele contêm as de `current`. */
function tallBeside(
  items: GridItem[],
  current: GridItem,
  toRight: boolean,
): GridItem | undefined {
  const [next] = items
    .filter(
      (item) =>
        item.y < current.y + current.h &&
        current.y < item.y + item.h &&
        (toRight
          ? item.x >= current.x + current.w
          : item.x + item.w <= current.x),
    )
    .sort((a, b) => (toRight ? a.x - b.x : b.x + b.w - (a.x + a.w)))
  const covers =
    next &&
    next.h > current.h &&
    next.y <= current.y &&
    next.y + next.h >= current.y + current.h
  return covers ? next : undefined
}

/** As pilhas que contam como um widget só neste movimento (TAM-40). */
function pilesFor(
  items: GridItem[],
  current: GridItem,
  toRight: boolean,
): Pile[] {
  const pile = (
    top: GridItem,
    tall: GridItem,
    id: string,
  ): Pile | undefined => {
    const members = pileBeside(items, top, tall)
    const block = { ...top, id, y: tall.y, h: tall.h }
    return members ? { id, block, members } : undefined
  }
  const tall = tallBeside(items, current, toRight)
  const own = tall && pile(current, tall, current.id)
  // Daí em diante, quem anda é o bloco: as pilhas do caminho contam para ele.
  const moving = own?.block ?? current
  const others = rowNeighbours(items, moving, toRight).flatMap(
    (next) => pile(next, moving, next.id) ?? [],
  )
  return own ? [own, ...others] : others
}

/** Troca cada pilha por um bloco só; `expand` devolve os widgets dela. */
function stackRow(items: GridItem[], current: GridItem, toRight: boolean) {
  const piles = pilesFor(items, current, toRight)
  const members = new Set(piles.flatMap((p) => p.members.map((m) => m.id)))
  const units = items.flatMap((item) => {
    const own = piles.find((p) => p.id === item.id)
    if (own) return [own.block]
    return members.has(item.id) ? [] : [item]
  })
  const expand = (moved: GridItem[]) => {
    const at = new Map(moved.map((item) => [item.id, item]))
    for (const { id, block, members } of piles) {
      const to = at.get(id) ?? block
      for (const member of members) {
        const y = member.y - block.y + to.y
        at.set(member.id, { ...member, x: to.x, y })
      }
    }
    return compactLikeGrid(items.map((item) => at.get(item.id) ?? item))
  }
  const unit = units.find((item) => item.id === current.id) ?? current
  // Pilha que fica onde está não muda a regra da troca.
  const movesPile = (moved: GridItem[]) =>
    piles.some(({ id, block }) =>
      moved.some((item) => item.id === id && item.x !== block.x),
    )
  return { units, unit, expand, movesPile }
}

/**
 * A troca de uma pilha nunca deixa um widget mais abaixo (TAM-40). Na mesma
 * linha, sem pilha, a troca vale sempre: o que está embaixo desce (TAM-34).
 */
function accept(
  items: GridItem[],
  result: GridItem[],
  movedPile: boolean,
): GridItem[] | null {
  const lower = result.some((item, index) => item.y > items[index].y)
  return movedPile && lower ? null : result
}

/**
 * Arrasto dentro da própria linha: troca com o vizinho já passado pela metade e,
 * antes disso, só encosta nele. `null` quando a regra não se aplica.
 */
function dragInRow(
  items: GridItem[],
  current: GridItem,
  to: { x: number; y: number },
): GridItem[] | null {
  if (to.x === current.x || Math.abs(to.y - current.y) * 2 > current.h) {
    return null
  }
  const toRight = to.x > current.x
  const { units, unit, expand, movesPile } = stackRow(items, current, toRight)
  const settled = (moved: GridItem[] | null) =>
    moved && accept(items, expand(moved), movesPile(moved))
  const moved = { ...unit, x: to.x }
  const neighbours = rowNeighbours(units, unit, toRight)
  const passed = neighbours.filter((other) => {
    const middle = other.x + other.w / 2
    return toRight ? moved.x + moved.w >= middle : moved.x <= middle
  })
  // Recusada a troca mais distante, vale a do vizinho alcançado antes dele.
  for (const other of passed.toReversed()) {
    const swapped = settled(swapInRow(units, unit, other))
    if (swapped) return swapped
  }
  if (passed.length > 0) return null
  const next = neighbours[0]
  if (!next || !overlaps(moved, next)) return null
  // A pilha só anda quando há troca.
  if (unit.h !== current.h) return items
  const x = toRight ? next.x - unit.w : next.x + next.w
  return settled(fitRow(units, [{ ...unit, x }]))
}

/**
 * O arrasto padrão da grade: o item empurra quem encontrar. Vai célula a célula
 * da origem ao destino, como a grade faz enquanto o ponteiro anda.
 */
function dragAndPush(
  items: GridItem[],
  current: GridItem,
  to: { x: number; y: number },
): GridItem[] {
  const dx = to.x - current.x
  const dy = to.y - current.y
  const steps = Math.max(Math.abs(dx), Math.abs(dy))
  let layout: ReturnType<typeof toLayout> = toLayout(items)
  for (let step = 1; step <= steps; step += 1) {
    const dragged = layout.find((item) => item.i === current.id)
    if (!dragged) break
    const moved = moveElement(
      layout,
      dragged,
      current.x + Math.round((dx * step) / steps),
      current.y + Math.round((dy * step) / steps),
      true,
      false,
      'vertical',
      GRID_COLUMNS,
      false,
    )
    layout = [...verticalCompactor.compact(moved, GRID_COLUMNS)]
  }
  return compactLikeGrid(items, layout)
}

/**
 * O arranjo com o widget `id` arrastado até `to`, sempre calculado a partir do
 * arranjo de antes do arrasto: voltar o ponteiro desfaz tudo (TAM-34 a TAM-37).
 */
export function dragItem(
  origin: GridItem[],
  id: string,
  to: { x: number; y: number },
): GridItem[] {
  const current = origin.find((item) => item.id === id)
  if (!current) return origin
  return dragInRow(origin, current, to) ?? dragAndPush(origin, current, to)
}

/** Uma coluna para o lado; com um vizinho da linha no caminho, troca com ele. */
function moveSideways(
  items: GridItem[],
  current: GridItem,
  step: -1 | 1,
): GridItem[] {
  const x = Math.max(0, Math.min(GRID_COLUMNS - current.w, current.x + step))
  if (x === current.x) return items
  const { units, unit, expand, movesPile } = stackRow(items, current, step > 0)
  const next = rowNeighbours(units, unit, step > 0)[0]
  const swapped =
    next && overlaps({ ...unit, x }, next) ? swapInRow(units, unit, next) : null
  return (
    (swapped && accept(items, expand(swapped), movesPile(swapped))) ??
    arrange(items, { ...current, x })
  )
}

/** Move pelo teclado: para os lados, ou passando o vizinho (TAM-20, TAM-38). */
export function moveItem(
  items: GridItem[],
  id: string,
  direction: MoveDirection,
): GridItem[] {
  const current = items.find((item) => item.id === id)
  if (!current) return items
  if (direction === 'left' || direction === 'right') {
    return moveSideways(items, current, direction === 'left' ? -1 : 1)
  }
  const y = rowPastNeighbour(items, current, direction)
  if (y === null) return items
  const moved = { ...current, y }
  if (direction === 'up') return arrange(items, moved)
  // Para baixo ninguém fica fixo: o vizinho sobe para a vaga e o item entra depois dele.
  const settled = new Map(
    compact(
      items.map((item) => (item.id === id ? moved : item)),
      undefined,
      id,
    ).map((item) => [item.id, item]),
  )
  return items.map((item) => settled.get(item.id) ?? item)
}

function tierWidth(tier: GridTier, item: GridItem): number {
  return tier === 'tablet' && sizeOfLayout(item) === 'P'
    ? GRID_COLUMNS / 2
    : GRID_COLUMNS
}

/** O arranjo mostrado em cada faixa de largura; nunca é gravado (TAM-19). */
export function displayLayout(items: GridItem[], tier: GridTier): GridItem[] {
  if (tier === 'wide') return items
  let x = 0
  let y = 0
  let rowHeight = 0
  return [...items].sort(byPosition).map((item) => {
    const w = tierWidth(tier, item)
    if (x + w > GRID_COLUMNS) {
      x = 0
      y += rowHeight
      rowHeight = 0
    }
    const placed = { ...item, x, y, w }
    x += w
    rowHeight = Math.max(rowHeight, item.h)
    return placed
  })
}

import {
  GRID_COLUMNS,
  sizeOfLayout,
  WIDGET_SIZES,
  type WidgetLayout,
  type WidgetSize,
} from '@ninbi/contracts'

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

/** Move pelo teclado: uma coluna para os lados, ou passando o vizinho (TAM-20). */
export function moveItem(
  items: GridItem[],
  id: string,
  direction: MoveDirection,
): GridItem[] {
  const current = items.find((item) => item.id === id)
  if (!current) return items
  if (direction === 'left' || direction === 'right') {
    const step = direction === 'left' ? -1 : 1
    const x = Math.max(0, Math.min(GRID_COLUMNS - current.w, current.x + step))
    return x === current.x ? items : arrange(items, { ...current, x })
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

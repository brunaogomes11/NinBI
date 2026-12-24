import { fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockElementSize } from '@/test/element-size'
import { makeQueryResult } from '@/test/fixtures/dashboards'
import { buildCartesian } from '../mapping/chart-data'
import type { RowInteraction } from '../row-interaction'
import { CartesianChartView } from './CartesianChartView'

const WIDTH = 210
const HEIGHT = 94

let restore: () => void
beforeEach(() => {
  restore = mockElementSize(WIDTH, HEIGHT)
})
afterEach(() => restore())

type Density = 'P' | 'M' | 'G'
type Row = [string, ...number[]]

const THREE: Row[] = [
  ['Norte', 10],
  ['Sul', 20],
  ['Leste', 15],
]

function draw(
  rows: Row[],
  density: Density,
  options: {
    horizontal?: boolean
    stacked?: boolean
    interaction?: RowInteraction
  } = {},
) {
  const series = (rows[0]?.slice(1) ?? []).map((_, i) => `v${i}`)
  const mapping = {
    x: 'c',
    series,
    horizontal: options.horizontal ?? true,
    stacked: options.stacked,
  }
  const built = buildCartesian(
    makeQueryResult({ columns: ['c', ...series], rows }),
    mapping,
  )
  if (!built.ok) throw new Error('dados inválidos no teste')
  return render(
    <CartesianChartView
      visualization="BAR"
      data={built.data}
      mapping={mapping}
      density={density}
      interaction={options.interaction}
    />,
  )
}

/** Os retângulos desenhados; largura negativa (valor negativo) é normalizada. */
function bars(container: HTMLElement) {
  return [...container.querySelectorAll('.recharts-bar-rectangle path')].map(
    (path) => {
      const read = (name: string) => Number(path.getAttribute(name))
      const [x, y, w, h] = ['x', 'y', 'width', 'height'].map(read) as [
        number,
        number,
        number,
        number,
      ]
      return {
        left: Math.min(x, x + w),
        right: Math.max(x, x + w),
        top: Math.min(y, y + h),
        bottom: Math.max(y, y + h),
      }
    },
  )
}

/** `count` barras visíveis, todas dentro da área do gráfico, uma sem cobrir a outra. */
function expectBars(container: HTMLElement, count: number) {
  const drawn = bars(container)
  expect(drawn).toHaveLength(count)
  for (const bar of drawn) {
    expect(bar.right - bar.left).toBeGreaterThan(0)
    expect(bar.bottom - bar.top).toBeGreaterThan(0)
    expect(bar.left).toBeGreaterThanOrEqual(0)
    expect(bar.right).toBeLessThanOrEqual(WIDTH)
    expect(bar.top).toBeGreaterThanOrEqual(0)
    expect(bar.bottom).toBeLessThanOrEqual(HEIGHT)
  }
  return drawn
}

const length = (bar: { left: number; right: number }) => bar.right - bar.left

const many = (count: number): Row[] =>
  Array.from({ length: count }, (_, i) => [`Item ${i + 1}`, i + 1])

describe('barras horizontais por tamanho', () => {
  it.each(['P', 'M', 'G'] as const)(
    'TAM-08 em %s há uma barra por categoria, com comprimento proporcional',
    (density) => {
      const { container } = draw(THREE, density)
      const [north, south, east] = expectBars(container, 3) as [
        ReturnType<typeof bars>[number],
        ReturnType<typeof bars>[number],
        ReturnType<typeof bars>[number],
      ]
      expect(length(south) / length(north)).toBeCloseTo(2, 1)
      expect(length(east) / length(north)).toBeCloseTo(1.5, 1)
      expect(north.top).toBeLessThan(south.top)
      expect(south.top).toBeLessThan(east.top)
    },
  )

  it.each([
    ['P', 6],
    ['M', 8],
    ['G', 10],
  ] as const)(
    'TAM-08 em %s, 10 categorias viram %i barras',
    (density, count) => {
      expectBars(draw(many(10), density).container, count)
    },
  )

  it.each([
    ['P', 3],
    ['M', 9],
    ['G', 12],
  ] as const)('TAM-08 em %s com 4 séries há %i barras', (density, count) => {
    const rows: Row[] = THREE.map(([name, v]) => [name, v as number, 5, 6, 7])
    expectBars(draw(rows, density).container, count)
  })

  it.each(['P', 'M', 'G'] as const)(
    'em %s desenha valores negativos, uma só categoria e rótulos repetidos',
    (density) => {
      const negative = draw(
        [
          ['a', -10],
          ['b', 20],
          ['c', -5],
        ],
        density,
      )
      const [first, second] = expectBars(negative.container, 3)
      // o negativo cresce para a esquerda da barra positiva
      expect(first?.right).toBeLessThanOrEqual((second?.left ?? 0) + 0.5)
      negative.unmount()

      const single = draw([['só', 7]], density)
      expectBars(single.container, 1)
      single.unmount()

      const repeated = draw(
        [
          ['igual', 10],
          ['igual', 20],
          ['igual', 30],
        ],
        density,
      )
      const tops = expectBars(repeated.container, 3).map((bar) => bar.top)
      expect(new Set(tops).size).toBe(3)
    },
  )

  it('TAM-08 empilhadas em P mostram a primeira série', () => {
    const rows: Row[] = [
      ['a', 1, 2],
      ['b', 3, 4],
    ]
    expectBars(draw(rows, 'P', { stacked: true }).container, 2)
  })

  it.each(['P', 'M', 'G'] as const)(
    'XFL-02 em %s o clique numa barra horizontal leva a linha dela',
    (density) => {
      const onRowClick = vi.fn()
      const { container } = draw(THREE, density, {
        interaction: { rows: [], selected: new Set(), onRowClick },
      })
      const marks = container.querySelectorAll('[data-row-index]')
      expect(marks).toHaveLength(3)
      fireEvent.click(marks[2] as Element)
      expect(onRowClick).toHaveBeenCalledWith(2)
    },
  )

  it.each(['P', 'M', 'G'] as const)(
    'em %s as barras verticais continuam uma por categoria',
    (density) => {
      expectBars(draw(THREE, density, { horizontal: false }).container, 3)
    },
  )
})

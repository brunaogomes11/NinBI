import { fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mockElementSize } from '@/test/element-size'
import { CartesianChartView } from './CartesianChartView'

let restore: () => void
beforeEach(() => {
  restore = mockElementSize(600, 300)
})
afterEach(() => restore())

const data = ['jan', 'fev', 'mar'].map((xLabel, x) => ({
  x,
  xLabel,
  s0: 10 + x,
}))

/** Para o mouse no meio do gráfico e devolve o ponto de destaque que aparece. */
async function hover(visualization: 'AREA' | 'LINE', clickable: boolean) {
  const { container } = render(
    <CartesianChartView
      visualization={visualization}
      data={data}
      mapping={{ x: 'mes', series: ['vendas'] }}
      interaction={
        clickable
          ? { rows: [0, 1, 2], selected: new Set(), onRowClick: () => {} }
          : undefined
      }
    />,
  )
  const wrapper = container.querySelector('.recharts-wrapper') as HTMLElement
  fireEvent.mouseMove(wrapper, { clientX: 300, clientY: 150 })
  return waitFor(() => {
    const dot = container.querySelector('.recharts-active-dot circle')
    expect(dot).not.toBeNull()
    return dot as SVGCircleElement
  })
}

describe('ponto de destaque de linha e área', () => {
  it.each(['LINE', 'AREA'] as const)(
    'XFL-02 em %s com "Ao clicar", deixa o clique chegar ao ponto de baixo',
    async (visualization) => {
      const dot = await hover(visualization, true)
      expect(dot).toHaveAttribute('pointer-events', 'none')
    },
  )

  it('XFL-02 sem "Ao clicar", o destaque continua como era e nada é clicável', async () => {
    const dot = await hover('LINE', false)
    expect(dot).not.toHaveAttribute('pointer-events')
    expect(document.querySelector('[data-row-index]')).toBeNull()
  })
})

describe('pontos do Pequeno', () => {
  it.each(['LINE', 'AREA'] as const)(
    'XFL-02 em %s, o primeiro, o último e o menor ficam inteiros no gráfico',
    async (visualization) => {
      const { container } = render(
        <CartesianChartView
          visualization={visualization}
          data={data}
          mapping={{ x: 'mes', series: ['vendas'] }}
          density="P"
          interaction={{
            rows: [0, 1, 2],
            selected: new Set(),
            onRowClick: () => {},
          }}
        />,
      )
      const dots = await waitFor(() => {
        const found = container.querySelectorAll('circle[data-row-index]')
        expect(found).toHaveLength(3)
        return [...found]
      })
      const svg = container.querySelector('.recharts-surface') as SVGElement
      const width = Number(svg.getAttribute('width'))
      const height = Number(svg.getAttribute('height'))
      for (const dot of dots) {
        const [cx, cy, r] = ['cx', 'cy', 'r'].map((name) =>
          Number(dot.getAttribute(name)),
        ) as [number, number, number]
        expect(cx - r).toBeGreaterThanOrEqual(0)
        expect(cx + r).toBeLessThanOrEqual(width)
        expect(cy - r).toBeGreaterThanOrEqual(0)
        expect(cy + r).toBeLessThanOrEqual(height)
      }
    },
  )
})

import { describe, expect, it } from 'vitest'
import { tickInterval } from './chart-data'
import { xAxisSpace } from './x-axis'

const measure = (label: string) => label.length * 10
const labels = (count: number, length: number) =>
  Array.from({ length: count }, () => 'x'.repeat(length))

describe('margens do eixo X', () => {
  it('TAM-24 sem largura medida não reserva nem pula', () => {
    expect(
      xAxisSpace({
        labels: labels(3, 10),
        chartWidth: null,
        band: false,
        measure,
      }),
    ).toEqual({ left: 0, right: 8, interval: 0 })
  })

  it('TAM-24 na linha, a direita guarda meio rótulo e o eixo Y cobre a esquerda', () => {
    const space = xAxisSpace({
      labels: labels(5, 10),
      chartWidth: 600,
      band: false,
      measure,
    })
    expect(space).toEqual({ left: 0, right: 52, interval: 0 })
  })

  it('TAM-24 nas barras, o recuo da faixa é descontado', () => {
    const space = xAxisSpace({
      labels: labels(5, 10),
      chartWidth: 600,
      band: true,
      measure,
    })
    expect(space.right).toBe(8)
  })

  it('TAM-24 a margem tem teto para não espremer o gráfico', () => {
    const space = xAxisSpace({
      labels: labels(5, 16),
      chartWidth: 320,
      band: false,
      measure,
    })
    expect(space).toMatchObject({ left: 26, right: 48 })
  })

  it('TAM-24 pula rótulos pela largura útil, já sem margens e eixo', () => {
    const space = xAxisSpace({
      labels: labels(12, 6),
      chartWidth: 400,
      band: false,
      measure,
    })
    expect(space.interval).toBe(2)
  })
})

describe('vizinhos no eixo X', () => {
  it('TAM-24 só os vizinhos mostrados decidem o intervalo, não o maior de todos', () => {
    const labels = ['a', 'b', 'c', 'd']
    const widths = { a: 90, b: 20, c: 90, d: 20 } as Record<string, number>
    const measure = (label: string) => widths[label] ?? 0
    expect(tickInterval(labels, 240, measure)).toBe(0)
    expect(tickInterval(labels, 200, measure)).toBe(1)
  })
})

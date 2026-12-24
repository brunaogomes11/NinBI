import { describe, expect, it } from 'vitest'
import {
  cartesianCut,
  cutSeries,
  fitLabel,
  headline,
  listCut,
  percentOf,
  pieCut,
  pieSlices,
  placeLabel,
  radialCut,
  shortLabel,
  tableCut,
} from './density'

const points = [10, 40, 5, null].map((value, i) => ({
  x: i,
  xLabel: `x${i}`,
  s0: value,
}))
const many = Array.from({ length: 12 }, (_, i) => ({
  x: i,
  xLabel: `x${i}`,
  s0: i,
}))
const categories = [5, 30, 10, 20, 15, 20].map((value, i) => ({
  key: `c${i}`,
  label: `c${i}`,
  value,
}))

describe('conteúdo por tamanho', () => {
  it('TAM-07 área mostra 1 série em P, 3 em M com aviso e todas em G', () => {
    const series = ['a', 'b', 'c', 'd']
    expect(cartesianCut('AREA', many, series, 'P')).toMatchObject({
      series: ['a'],
      notices: [],
    })
    expect(cartesianCut('AREA', many, series, 'M')).toMatchObject({
      series: ['a', 'b', 'c'],
      notices: ['Mostrando 3 de 4 séries'],
    })
    expect(cartesianCut('AREA', many, series, 'G')).toEqual({
      data: many,
      series,
      notices: [],
    })
  })

  it('TAM-08 barras mostram 6, 8 ou todas as categorias', () => {
    const p = cartesianCut('BAR', many, ['a'], 'P')
    expect([p.data.length, p.notices]).toEqual([6, ['+6 categorias']])
    const m = cartesianCut('BAR', many, ['a'], 'M')
    expect([m.data.length, m.notices]).toEqual([
      8,
      ['Mostrando 8 de 12 categorias'],
    ])
    expect(cartesianCut('BAR', many, ['a'], 'G').notices).toEqual([])
  })

  it('TAM-07/08 o destaque é o último valor, ou o maior nas barras', () => {
    expect(headline('LINE', points)).toEqual({ value: 5, label: 'x2' })
    expect(headline('BAR', points)).toEqual({ value: 40, label: 'x1' })
    expect(headline('AREA', [])).toBeNull()
  })

  it('TAM-09 pizza agrega o resto em P e M, sem linha para filtrar', () => {
    expect(pieSlices(categories, 'P')).toEqual([
      { label: 'c1', value: 30, index: 1 },
      { label: 'Resto', value: 70, index: null },
    ])
    const medium = pieSlices(categories, 'M')
    expect(medium.map((s) => s.label)).toEqual([
      'c1',
      'c3',
      'c5',
      'c4',
      'Outros',
    ])
    expect(medium.at(-1)).toEqual({ label: 'Outros', value: 15, index: null })
    expect(pieSlices(categories, 'G')).toHaveLength(6)
    expect(percentOf(30, medium)).toBe('30%')
    expect(pieSlices(categories.slice(0, 1), 'P')).toHaveLength(1)
  })

  it('TAM-09 o G lista os primeiros, soma o resto e mantém a porcentagem', () => {
    const large = pieSlices(categories, 'G', 4)
    expect(large.map((s) => [s.label, s.value, s.index])).toEqual([
      ['c0', 5, 0],
      ['c1', 30, 1],
      ['c2', 10, 2],
      ['c3', 20, 3],
      ['Outros', 35, null],
    ])
    expect(percentOf(30, large)).toBe(percentOf(30, pieSlices(categories, 'M')))
  })

  it('TAM-09 o aviso do G conta só categorias válidas', () => {
    // 13 linhas, 9 delas nulas: só 4 categorias, e a da 13ª linha fica de fora
    expect(pieCut([0, 1, 2, 12], 12, 'G')).toEqual({
      large: 3,
      notice: 'Mostrando 3 de 4 categorias',
    })
    // nada válido além das 12 primeiras linhas: sem aviso
    expect(pieCut([0, 1, 2], 12, 'G').notice).toBeUndefined()
    expect(pieCut([0, 1, 2, 12], 12, 'M').notice).toBeUndefined()
  })

  it('TAM-10 radial mostra 3 ou 5 barras e o maior de todos', () => {
    const p = radialCut(categories, 'P')
    expect([p.shown.length, p.largest?.label, p.more]).toEqual([
      3,
      'c1',
      '+3 itens',
    ])
    expect(radialCut(categories, 'M').more).toBe('+1 item')
    expect(radialCut(categories, 'G').more).toBeUndefined()
  })

  it('TAM-11 radar mostra 1, 2 ou todas as séries', () => {
    expect(cutSeries(['a', 'b', 'c'], 'radar', 'P')).toEqual({
      series: ['a'],
      notice: undefined,
    })
    expect(cutSeries(['a', 'b', 'c'], 'radar', 'M').notice).toBe(
      'Mostrando 2 de 3 séries',
    )
    expect(cutSeries(['a', 'b'], 'radar', 'M').notice).toBeUndefined()
  })

  it('TAM-13 tabela corta colunas e linhas e só avisa o que omitiu', () => {
    expect(tableCut(6, 24, 'P')).toEqual({
      columns: 2,
      rows: 2,
      notice: '+22 linhas · +4 colunas',
    })
    expect(tableCut(2, 2, 'P').notice).toBeUndefined()
    expect(tableCut(6, 24, 'M')).toEqual({
      columns: 4,
      rows: null,
      notice: 'Mostrando 4 de 6 colunas',
    })
    expect(tableCut(6, 24, 'G').notice).toBeUndefined()
  })

  it('TAM-14 lista mostra 3 itens em P e os 2 valores só em G', () => {
    expect(listCut(14, 'P')).toEqual({
      shown: 3,
      values: 1,
      secondary: false,
      more: '+11 itens',
    })
    expect(listCut(14, 'M')).toMatchObject({ shown: 14, values: 1 })
    expect(listCut(14, 'G')).toMatchObject({ shown: 14, values: 2 })
    expect(listCut(2, 'P').more).toBeUndefined()
  })

  it('TAM-24 rótulo longo ganha reticências', () => {
    expect(shortLabel('curto', 10)).toBe('curto')
    expect(shortLabel('um rótulo comprido', 10)).toBe('um rótulo…')
  })

  it('TAM-24 o rótulo é cortado pela largura medida, não pela contagem', () => {
    // medidor injetado: "W" vale 12 px, o resto 6 px
    const measure = (text: string) =>
      Array.from(text).reduce((sum, c) => sum + (c === 'W' ? 12 : 6), 0)
    expect(fitLabel('Sul', 60, measure)).toBe('Sul')
    expect(fitLabel('Loja do Centro', 60, measure)).toBe('Loja do C…')
    expect(fitLabel('WWWWWWWW', 60, measure)).toBe('WWWW…')
    // o espaço antes das reticências sai, e um par substituto não é partido
    expect(fitLabel('Loja do Centro', 36, measure)).toBe('Loja…')
    expect(fitLabel('🏬🏬🏬🏬', 18, measure)).toBe('🏬🏬…')
    expect(fitLabel('abc', 0, measure)).toBe('…')
  })

  it('TAM-24 o espaço do rótulo vai da âncora até a borda', () => {
    expect(placeLabel(80, 'end', 40, 300).room).toBe(78)
    expect(placeLabel(250, 'start', 40, 300).room).toBe(48)
  })

  it('TAM-24 o rótulo centrado que passaria da borda encosta nela', () => {
    expect(placeLabel(150, 'middle', 40, 300)).toEqual({
      x: 150,
      anchor: 'middle',
      room: 296,
    })
    expect(placeLabel(290, 'middle', 40, 300)).toEqual({
      x: 298,
      anchor: 'end',
      room: 296,
    })
    expect(placeLabel(10, 'middle', 40, 300)).toEqual({
      x: 2,
      anchor: 'start',
      room: 296,
    })
  })
})

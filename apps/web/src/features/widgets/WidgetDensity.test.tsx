import {
  MESSAGES,
  type QueryResultDto,
  type ResultValue,
  type WidgetDto,
} from '@ninbi/contracts'
import { screen, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import { mockElementSize, resizeTo } from '@/test/element-size'
import { makeQueryResult, makeWidget } from '@/test/fixtures/dashboards'
import { renderApp } from '@/test/renderApp'
import { WidgetCard } from './WidgetCard'

const DIMENSIONS = { P: [3, 2], M: [6, 4], G: [12, 5] } as const
type Size = keyof typeof DIMENSIONS

let restore: (() => void) | undefined
afterEach(() => restore?.())

const resultOf = (columns: string[], rows: ResultValue[][]) =>
  makeQueryResult({ columns, rows })

const MONTHS = resultOf(
  ['mes', 'a', 'b', 'c', 'd'],
  Array.from({ length: 12 }, (_, i) => [`m${i + 1}`, i + 1, 2, 3, 4]),
)
const CATEGORIES = resultOf(
  ['c', 'v'],
  Array.from({ length: 14 }, (_, i) => [`Cat ${i + 1}`, 100 - i]),
)

const SERIES = ['a', 'b', 'c', 'd']
const MAPPINGS: Record<string, unknown> = {
  AREA: { x: 'mes', series: SERIES, stacked: false },
  LINE: { x: 'mes', series: SERIES },
  BAR: { x: 'mes', series: SERIES, stacked: false, horizontal: false },
  RADAR: { axis: 'mes', series: SERIES },
  PIE: { category: 'c', value: 'v', donut: false },
  RADIAL: { category: 'c', value: 'v' },
}

/** Um card de um tamanho, medido como `box` (por padrão grande o bastante para não cortar). */
function open(
  visualization: string,
  size: Size,
  result: QueryResultDto | { error: string },
  options: {
    mapping?: unknown
    box?: [number, number]
    overrides?: Partial<WidgetDto>
  } = {},
) {
  restore = mockElementSize(...(options.box ?? [960, 500]))
  const [w, h] = DIMENSIONS[size]
  const mapping = options.mapping ?? MAPPINGS[visualization]
  const widget = makeWidget({
    title: 'Card',
    visualization: visualization as WidgetDto['visualization'],
    config: mapping ? { mapping: mapping as never } : {},
    layout: { x: 0, y: 0, w, h },
    ...options.overrides,
  })
  let runs = 0
  const view = renderApp('/', {
    routes: [
      {
        path: '/',
        element: <WidgetCard dashboardId="d-1" version={1} widget={widget} />,
      },
    ],
    handlers: [
      http.post('/api/dashboards/d-1/widgets/:id/run', () => {
        runs += 1
        return 'error' in result
          ? HttpResponse.json(
              { code: 'QUERY_FAILED', message: result.error },
              { status: 400 },
            )
          : HttpResponse.json(result)
      }),
    ],
  })
  const card = () =>
    view.container.querySelector('[data-density]') as HTMLElement
  return { ...view, card, runs: () => runs }
}

const axisTicks = (container: HTMLElement) =>
  container.querySelectorAll('.recharts-cartesian-axis-tick')
const legendTexts = (container: HTMLElement) =>
  [
    ...container.querySelectorAll(
      '.recharts-legend-wrapper li, .recharts-legend-wrapper > div > div',
    ),
  ]
    .map((item) => item.textContent)
    .filter(Boolean)

describe('conteúdo do card por tamanho', () => {
  it.each(['AREA', 'LINE'])(
    'TAM-07 %s em P mostra o último valor, o rótulo e o minigráfico sem eixos',
    async (visualization) => {
      const { container } = open(visualization, 'P', MONTHS)
      expect(await screen.findByText('12')).toBeInTheDocument()
      expect(screen.getByTitle('m12')).toHaveTextContent('m12')
      expect(axisTicks(container)).toHaveLength(0)
      expect(container.querySelector('.recharts-cartesian-grid')).toBeNull()
      expect(screen.queryByText(/séries/)).not.toBeInTheDocument()
    },
  )

  it.each(['AREA', 'LINE'])(
    'TAM-07 %s em M mostra 3 séries com aviso e em G todas, sem aviso',
    async (visualization) => {
      const m = open(visualization, 'M', MONTHS)
      expect(
        await screen.findByText('Mostrando 3 de 4 séries'),
      ).toBeInTheDocument()
      expect(axisTicks(m.container).length).toBeGreaterThan(0)
      m.unmount()
      restore?.()
      const g = open(visualization, 'G', MONTHS)
      await waitFor(() =>
        expect(axisTicks(g.container).length).toBeGreaterThan(0),
      )
      expect(screen.queryByText(/Mostrando/)).not.toBeInTheDocument()
      expect(legendTexts(g.container).join()).toContain('d')
    },
  )

  it('TAM-08 barras em P mostram o maior, fora das 6 primeiras, e +6 categorias', async () => {
    open('BAR', 'P', MONTHS)
    expect(await screen.findByText('12')).toBeInTheDocument()
    expect(screen.getByText(MESSAGES.largestItem('m12'))).toBeInTheDocument()
    expect(screen.getByText('+6 categorias')).toBeInTheDocument()
  })

  it('TAM-08 barras em M avisam 8 de 12 categorias e 3 de 4 séries; em G, nada', async () => {
    const m = open('BAR', 'M', MONTHS)
    expect(
      await screen.findByText('Mostrando 8 de 12 categorias'),
    ).toBeInTheDocument()
    expect(screen.getByText('Mostrando 3 de 4 séries')).toBeInTheDocument()
    m.unmount()
    restore?.()
    const g = open('BAR', 'G', MONTHS)
    await waitFor(() =>
      expect(axisTicks(g.container).length).toBeGreaterThan(12),
    )
    expect(screen.queryByText(/Mostrando/)).not.toBeInTheDocument()
  })

  it('TAM-09 pizza em M mostra os 4 maiores e Outros; em G, 12 itens e Outros com valor e %', async () => {
    const m = open('PIE', 'M', CATEGORIES)
    expect(await screen.findByTitle('Outros')).toBeInTheDocument()
    expect(m.container.querySelectorAll('li')).toHaveLength(5)
    expect(m.container.querySelector('li')).toHaveTextContent('Cat 18%')
    m.unmount()
    restore?.()
    const g = open('PIE', 'G', CATEGORIES)
    expect(
      await screen.findByText('Mostrando 12 de 14 categorias'),
    ).toBeInTheDocument()
    const items = g.container.querySelectorAll('li')
    // 12 categorias e "Outros"
    expect(items).toHaveLength(13)
    // 100 de 1309 (o total das 14 linhas)
    expect(items[0]).toHaveTextContent('Cat 1100 · 8%')
    // as duas omitidas: 88 + 87
    expect(items[12]).toHaveTextContent('Outros175 · 13%')
  })

  it('TAM-10 radial mostra 3, 5 ou 12 itens e diz quantos faltam', async () => {
    const p = open('RADIAL', 'P', CATEGORIES)
    expect(await screen.findByText('+11 itens')).toBeInTheDocument()
    expect(screen.getByTitle('Cat 1')).toBeInTheDocument()
    expect(screen.getByText('100')).toBeInTheDocument()
    p.unmount()
    restore?.()
    const m = open('RADIAL', 'M', CATEGORIES)
    expect(await screen.findByText('+9 itens')).toBeInTheDocument()
    expect(m.container.querySelectorAll('li')).toHaveLength(5)
    m.unmount()
    restore?.()
    const g = open('RADIAL', 'G', CATEGORIES)
    expect(
      await screen.findByText('Mostrando 12 de 14 categorias'),
    ).toBeInTheDocument()
    expect(g.container.querySelectorAll('li')).toHaveLength(12)
  })

  it('TAM-09 com linhas nulas o aviso do G conta só as categorias válidas', async () => {
    const data = resultOf(
      ['c', 'v'],
      Array.from({ length: 13 }, (_, i) => [
        `Loja ${i + 1}`,
        i < 3 || i === 12 ? 10 : null,
      ]),
    )
    const { container } = open('PIE', 'G', data)
    expect(
      await screen.findByText('Mostrando 3 de 4 categorias'),
    ).toBeInTheDocument()
    expect(container.querySelectorAll('li')).toHaveLength(4)
  })

  it.each([
    [
      'uma válida depois do corte',
      [0, 1, 2, 12],
      'Mostrando 3 de 4 categorias',
    ],
    ['só nulos depois do corte', [0, 1, 2], null],
  ])(
    'TAM-10 radial em G com %s conta só as categorias válidas no aviso',
    async (_, valid, notice) => {
      const data = resultOf(
        ['c', 'v'],
        Array.from({ length: 14 }, (_, i) => [
          `Loja ${i + 1}`,
          valid.includes(i) ? 10 : null,
        ]),
      )
      const { container } = open('RADIAL', 'G', data)
      await waitFor(() =>
        expect(container.querySelectorAll('li')).toHaveLength(3),
      )
      if (notice) expect(screen.getByText(notice)).toBeInTheDocument()
      else expect(screen.queryByText(/Mostrando/)).not.toBeInTheDocument()
    },
  )

  it('TAM-09 o mesmo item tem o mesmo percentual em M e em G', async () => {
    const data = resultOf(
      ['c', 'v'],
      [
        ...Array.from({ length: 12 }, (_, i) => [`Loja ${i + 1}`, 10]),
        ['Loja 13', 500],
        ['Loja 14', 380],
      ],
    )
    const percentOfFirstStore = async (size: Size) => {
      const view = open('PIE', size, data)
      const name = await screen.findByTitle('Loja 1')
      // só o detalhe: no `li` inteiro, "Loja 1" colado em "1%" se lê como 11%
      const detail = name.closest('li')?.lastElementChild?.textContent
      const percent = detail?.match(/(\d+)%$/)?.[1]
      view.unmount()
      restore?.()
      return percent
    }
    const medium = await percentOfFirstStore('M')
    const large = await percentOfFirstStore('G')
    // 10 de 1000, o total das 14 linhas
    expect(medium).toBe('1')
    expect(large).toBe(medium)
  })

  it.each([2, 12])(
    'TAM-09 pizza em G com %i linhas não cria Outros nem avisa',
    async (count) => {
      const { container } = open(
        'PIE',
        'G',
        resultOf(
          ['c', 'v'],
          Array.from({ length: count }, (_, i) => [`Cat ${i + 1}`, 10]),
        ),
      )
      await screen.findByTitle('Cat 1')
      expect(container.querySelectorAll('li')).toHaveLength(count)
      expect(screen.queryByTitle('Outros')).not.toBeInTheDocument()
      expect(screen.queryByText(/Mostrando/)).not.toBeInTheDocument()
    },
  )

  it('TAM-11 radar mostra 1, 2 ou 4 séries, sem rótulos em P', async () => {
    const polygons = (container: HTMLElement) =>
      container.querySelectorAll('.recharts-radar')
    const ticks = (container: HTMLElement) =>
      container.querySelectorAll('.recharts-polar-angle-axis-tick text')
    for (const [size, series, labels] of [
      ['P', 1, 0],
      ['M', 2, 12],
      ['G', 4, 12],
    ] as const) {
      const view = open('RADAR', size, MONTHS)
      await waitFor(() => expect(polygons(view.container)).toHaveLength(series))
      expect(ticks(view.container)).toHaveLength(labels)
      expect(view.container.querySelectorAll('li')).toHaveLength(
        size === 'P' ? 0 : series,
      )
      expect(Boolean(screen.queryByText('Mostrando 2 de 4 séries'))).toBe(
        size === 'M',
      )
      view.unmount()
      restore?.()
    }
  })

  it.each([
    ['P', 'text-[26px]', false],
    ['M', 'text-[38px]', true],
    ['G', 'text-[48px]', true],
  ] as const)('TAM-12 KPI em %s usa %s', async (size, font, column) => {
    open('KPI', size, resultOf(['total', 'var'], [[1234, 5]]), {
      mapping: { value: 'total', change: 'var' },
    })
    expect(await screen.findByText('1.234')).toHaveClass(font)
    expect(Boolean(screen.queryByText('total'))).toBe(column)
  })

  const WIDE = resultOf(
    ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'],
    Array.from({ length: 60 }, (_, i) => [i, 'b', 'c', 'd', 'e', 'f']),
  )

  it.each([
    ['P', 2, 2, '+58 linhas · +4 colunas', false],
    ['M', 4, 50, 'Mostrando 4 de 6 colunas', true],
    ['G', 6, 50, null, true],
  ] as const)(
    'TAM-13 tabela em %s mostra %i colunas e %i linhas',
    async (size, columns, rows, notice, interactive) => {
      const { container } = open('TABLE', size, WIDE)
      await screen.findByText('c1')
      expect(container.querySelectorAll('th')).toHaveLength(columns)
      expect(container.querySelectorAll('tbody tr')).toHaveLength(rows)
      if (notice) expect(screen.getByText(notice)).toBeInTheDocument()
      else expect(screen.queryByText(/Mostrando|\+/)).not.toBeInTheDocument()
      expect(container.querySelectorAll('th button')).toHaveLength(
        interactive ? columns : 0,
      )
      expect(
        Boolean(screen.queryByRole('button', { name: 'Próxima página' })),
      ).toBe(interactive)
    },
  )

  it('TAM-13 tabela que cabe inteira em P não avisa nada', async () => {
    const { container } = open(
      'TABLE',
      'P',
      resultOf(
        ['a', 'b'],
        [
          [1, 2],
          [3, 4],
        ],
      ),
    )
    await screen.findByText('a')
    expect(container.querySelectorAll('tbody tr')).toHaveLength(2)
    expect(screen.queryByText(/\+/)).not.toBeInTheDocument()
  })

  it.each([
    ['P', 3, false, false, '+2 itens'],
    ['M', 5, true, false, null],
    ['G', 5, true, true, null],
  ] as const)(
    'TAM-14 lista em %s',
    async (size, items, secondary, second, more) => {
      const { container } = open(
        'LIST',
        size,
        resultOf(
          ['n', 'd', 'v1', 'v2'],
          Array.from({ length: 5 }, (_, i) => [`N${i}`, 'desc', 7, 9]),
        ),
        { mapping: { primary: 'n', secondary: 'd', values: ['v1', 'v2'] } },
      )
      await screen.findByText('N0')
      expect(container.querySelectorAll('li')).toHaveLength(items)
      expect(screen.queryAllByText('desc').length > 0).toBe(secondary)
      expect(screen.queryAllByText('7')).toHaveLength(items)
      expect(screen.queryAllByText('9').length > 0).toBe(second)
      if (more) expect(screen.getByText(more)).toBeInTheDocument()
      else expect(screen.queryByText(/\+/)).not.toBeInTheDocument()
    },
  )

  it.each([
    ['P', false, false, '2 pontos'],
    ['M', false, true, null],
    ['G', true, true, null],
  ] as const)(
    'TAM-15 mapa em %s: rótulo %s, zoom %s',
    async (size, label, zoom, count) => {
      const { container } = open(
        'MAP',
        size,
        resultOf(
          ['n', 'lat', 'lon'],
          [
            ['Centro', -23, -46],
            ['Norte', -3, -60],
          ],
        ),
        { mapping: { label: 'n', lat: 'lat', lon: 'lon' } },
      )
      await waitFor(() =>
        expect(container.querySelectorAll('.leaflet-marker-icon')).toHaveLength(
          2,
        ),
      )
      expect(Boolean(screen.queryByText('Centro'))).toBe(label)
      expect(Boolean(container.querySelector('.leaflet-control-zoom'))).toBe(
        zoom,
      )
      expect(Boolean(screen.queryByText('2 pontos'))).toBe(count !== null)
    },
  )

  // Opções de mapeamento fora do padrão: conta as formas desenhadas, não só os textos.
  it.each([
    ['P', 6],
    ['M', 24],
    ['G', 48],
  ] as const)(
    'TAM-08 barras empilhadas em %s desenham %i retângulos',
    async (size, count) => {
      const { container } = open('BAR', size, MONTHS, {
        mapping: { x: 'mes', series: SERIES, stacked: true, horizontal: false },
      })
      await waitFor(() =>
        expect(
          container.querySelectorAll('.recharts-bar-rectangle path'),
        ).toHaveLength(count),
      )
    },
  )

  it.each([
    ['P', 1],
    ['M', 3],
    ['G', 4],
  ] as const)(
    'TAM-07 área empilhada em %s desenha %i áreas',
    async (size, count) => {
      const { container } = open('AREA', size, MONTHS, {
        mapping: { x: 'mes', series: SERIES, stacked: true },
      })
      await waitFor(() =>
        expect(
          container.querySelectorAll('path.recharts-area-area'),
        ).toHaveLength(count),
      )
    },
  )

  it.each([
    ['P', 2],
    ['M', 5],
    ['G', 13],
  ] as const)('TAM-09 donut em %s desenha %i fatias', async (size, count) => {
    const { container } = open('PIE', size, CATEGORIES, {
      mapping: { category: 'c', value: 'v', donut: true },
    })
    await waitFor(() =>
      expect(
        container.querySelectorAll('.recharts-pie-sector path'),
      ).toHaveLength(count),
    )
  })

  it.each(['P', 'M', 'G'] as const)(
    'TAM-12 KPI sem variação em %s não desenha o chip',
    async (size) => {
      const { container } = open('KPI', size, resultOf(['total'], [[7]]), {
        mapping: { value: 'total', change: null },
      })
      expect(await screen.findByText('7')).toBeInTheDocument()
      expect(container.querySelector('[data-direction]')).toBeNull()
    },
  )

  it.each(['P', 'M', 'G'] as const)(
    'TAM-14 lista em %s sem texto secundário nem valores só mostra o principal',
    async (size) => {
      const { container } = open('LIST', size, resultOf(['n'], [['Um']]), {
        mapping: { primary: 'n', secondary: null, values: [] },
      })
      await screen.findByText('Um')
      expect(container.querySelectorAll('li p')).toHaveLength(1)
      expect(container.querySelectorAll('li > span')).toHaveLength(0)
    },
  )

  it('TAM-15 mapa G sem coluna de rótulo desenha os pontos sem chip', async () => {
    const { container } = open(
      'MAP',
      'G',
      resultOf(['lat', 'lon'], [[-3, -60]]),
      {
        mapping: { lat: 'lat', lon: 'lon', label: null },
      },
    )
    await waitFor(() =>
      expect(container.querySelectorAll('.leaflet-marker-icon')).toHaveLength(
        1,
      ),
    )
    expect(container.querySelector('.leaflet-marker-icon')).toHaveTextContent(
      '',
    )
  })

  it.each(['LINE', 'AREA'])(
    'TAM-24 o último rótulo do eixo X de %s não vira só reticências',
    async (visualization) => {
      const names = ['Loja do Centro Histórico', 'Leste', 'Sul']
      const { container } = open(
        visualization,
        'G',
        resultOf(
          ['mes', 'a'],
          names.map((name, i) => [name, i + 1]),
        ),
        { mapping: { x: 'mes', series: ['a'], stacked: false } },
      )
      // os ticks do eixo X são os textos que não são número
      const labels = () =>
        [...container.querySelectorAll('.recharts-surface text')]
          .map((tick) => tick.lastChild?.textContent ?? '')
          .filter((text) => Number.isNaN(Number(text.replace(',', '.'))))
      await waitFor(() => expect(labels()).toHaveLength(3))
      expect(labels().at(-1)).toBe('Sul')
    },
  )

  it.each([
    [279, 500, 'P'],
    [280, 500, 'M'],
    [900, 239, 'P'],
    [900, 240, 'G'],
    [639, 500, 'M'],
    [640, 500, 'G'],
  ] as const)(
    'TAM-06 card G medindo %ix%i mostra o conteúdo de %s',
    async (width, height, density) => {
      const { card } = open('TABLE', 'G', WIDE, { box: [width, height] })
      await screen.findByText('c1')
      expect(card()).toHaveAttribute('data-density', density)
    },
  )

  it('TAM-06/TAM-16 o conteúdo acompanha o card medido sem executar de novo', async () => {
    const view = open('TABLE', 'G', WIDE)
    await screen.findByText('c6')
    resizeTo(250, 200)
    expect(screen.getByText('+58 linhas · +4 colunas')).toBeInTheDocument()
    resizeTo(960, 500)
    expect(screen.getByText('c6')).toBeInTheDocument()
    expect(view.runs()).toBe(1)
  })

  it.each(['P', 'M', 'G'] as const)(
    'TAM-23 erro em %s mantém a mensagem e Tentar novamente',
    async (size) => {
      const message = 'Falha no banco. '.repeat(30).trim()
      open('TABLE', size, { error: message })
      expect(
        await screen.findByRole('button', { name: 'Tentar novamente' }),
      ).toBeInTheDocument()
      const alert = screen.getByRole('alert')
      if (size === 'P') {
        expect(alert).toHaveClass('line-clamp-3')
        expect(alert).toHaveAttribute('title', alert.textContent)
      } else {
        expect(alert).not.toHaveClass('line-clamp-3')
      }
    },
  )

  it.each(['P', 'M', 'G'] as const)(
    'TAM-23 vazio e sem consulta em %s mostram a mensagem atual',
    async (size) => {
      const empty = open('BAR', size, resultOf(['mes'], []))
      expect(await screen.findByText(MESSAGES.queryNoData)).toBeInTheDocument()
      empty.unmount()
      restore?.()
      open('BAR', size, MONTHS, {
        overrides: { hasQuery: false, cypher: null },
      })
      expect(screen.getByText(MESSAGES.widgetNoQuery)).toBeInTheDocument()
    },
  )

  it('TAM-24 título, célula e item cortados guardam o texto inteiro na dica', async () => {
    const long = 'Loja do Centro Histórico de São José dos Campos'
    open('TABLE', 'P', resultOf(['nome'], [[long]]), {
      overrides: { title: long },
    })
    expect(await screen.findByRole('cell')).toHaveAttribute('title', long)
    const heading = screen.getByRole('heading')
    expect(heading).toHaveClass('truncate')
    expect(heading).toHaveAttribute('title', long)
  })
})

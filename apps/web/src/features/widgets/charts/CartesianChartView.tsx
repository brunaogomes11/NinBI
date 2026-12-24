import { MESSAGES, type WidgetSize } from '@ninbi/contracts'
import { useEffect, useId, useRef, useState } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from 'recharts'
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
} from '@/components/ui/chart'
import { formatNumber } from '@/lib/format'
import {
  buildChartConfig,
  type CartesianPoint,
  seriesColor,
} from '../mapping/chart-data'
import { cartesianCut, headline, shortLabel } from '../mapping/density'
import {
  VALUE_AXIS_WIDTH,
  type XAxisSpace,
  xAxisSpace,
} from '../mapping/x-axis'
import { type RowInteraction, rowProps } from '../row-interaction'
import { WidgetNote } from '../WidgetMessage'
import { categoryTick, useFontsReady } from './CategoryTick'
import { AXIS_PROPS, GRID_PROPS, NinbiTooltip } from './chart-theme'
import { measureText } from './measure-text'

export interface CartesianMapping {
  x: string
  series: string[]
  stacked?: boolean
  horizontal?: boolean
}

export interface CartesianChartViewProps {
  visualization: 'AREA' | 'BAR' | 'LINE'
  data: CartesianPoint[]
  mapping: CartesianMapping
  /** Presente quando o widget tem "Ao clicar" e a página está em visualização. */
  interaction?: RowInteraction
  density?: WidgetSize
}

const MAX_X_TICK = 16
/** Espaço dos nomes das barras horizontais; cabe em 390 px sem espremer as barras. */
const CATEGORY_AXIS_WIDTH = 88

interface DotProps {
  cx?: number
  cy?: number
  index?: number
}

/** Ponto clicável de linha e área (XFL-02). */
function clickableDot(interaction: RowInteraction, color: string) {
  return ({ cx, cy, index = 0 }: DotProps) => {
    if (cx === undefined || cy === undefined) return <g key={`dot-${index}`} />
    return (
      <circle
        key={`dot-${index}`}
        cx={cx}
        cy={cy}
        r={5}
        fill={color}
        {...rowProps(interaction, index)}
      />
    )
  }
}

/**
 * O ponto de destaque do Recharts é desenhado sobre o ponto clicável quando o
 * mouse para nele; com "Ao clicar", ele deixa o clique passar (XFL-02).
 */
function activeDotProps(interaction: RowInteraction | undefined) {
  return interaction ? { pointerEvents: 'none' } : true
}

/** Largura do elemento, atualizada quando o card muda de tamanho (CHART-08). */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number | null>(null)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return { ref, width }
}

/**
 * O P não mostra eixos, grade nem legenda; linha e área usam a faixa dos próprios
 * valores. As barras horizontais precisam dos dois eixos, mesmo escondidos: sem eles
 * o Recharts trata a categoria como número.
 */
function miniParts(
  visualization: CartesianChartViewProps['visualization'],
  horizontal: boolean,
) {
  const tooltip = <ChartTooltip key="tooltip" content={<NinbiTooltip />} />
  if (horizontal) {
    return [
      <XAxis key="x" type="number" hide />,
      <YAxis key="y" type="category" dataKey="xLabel" hide />,
      tooltip,
    ]
  }
  if (visualization === 'BAR') return [tooltip]
  return [<YAxis key="y" hide domain={['dataMin', 'dataMax']} />, tooltip]
}

/**
 * Folga do traçado. Sem eixos, linha e área do P encostariam os pontos das pontas
 * e o de menor valor na borda, cortando-os pela metade (XFL-02).
 */
function chartMargin(mini: boolean, bars: boolean, space: XAxisSpace) {
  const { left, right } = space
  if (!mini || bars) return { top: 8, right, bottom: 0, left }
  return { top: 8, right, bottom: 8, left: 8 }
}

/** Margens e intervalo do eixo X; só o gráfico em pé, com eixos, reserva borda. */
function axisSpace(
  data: CartesianPoint[],
  visualization: CartesianChartViewProps['visualization'],
  upright: boolean,
  width: number | null,
): XAxisSpace {
  return xAxisSpace({
    labels: data.map((point) => shortLabel(point.xLabel, MAX_X_TICK)),
    chartWidth: upright ? width : null,
    band: visualization === 'BAR',
    measure: measureText,
  })
}

function fullParts(
  seriesCount: number,
  horizontal: boolean,
  width: number | null,
  interval: number,
) {
  return [
    <CartesianGrid
      key="grid"
      {...GRID_PROPS}
      vertical={horizontal}
      horizontal={!horizontal}
    />,
    horizontal ? (
      <XAxis
        key="x"
        type="number"
        {...AXIS_PROPS}
        tickFormatter={(value: number) => formatNumber(value)}
      />
    ) : (
      <XAxis
        key="x"
        dataKey="xLabel"
        interval={interval}
        {...AXIS_PROPS}
        tick={categoryTick({
          chartWidth: width ?? undefined,
          maxChars: MAX_X_TICK,
        })}
        tickMargin={8}
      />
    ),
    horizontal ? (
      <YAxis
        key="y"
        type="category"
        dataKey="xLabel"
        interval={0}
        width={CATEGORY_AXIS_WIDTH}
        {...AXIS_PROPS}
        tick={categoryTick()}
      />
    ) : (
      <YAxis
        key="y"
        width={VALUE_AXIS_WIDTH}
        {...AXIS_PROPS}
        tickFormatter={(value: number) => formatNumber(value)}
      />
    ),
    <ChartTooltip key="tooltip" content={<NinbiTooltip />} />,
    seriesCount > 1 ? (
      <ChartLegend key="legend" content={<ChartLegendContent />} />
    ) : null,
  ]
}

/** O número do P: último valor ou, nas barras, o maior de todos (TAM-07, TAM-08). */
function Headline({
  visualization,
  data,
  all,
}: {
  visualization: CartesianChartViewProps['visualization']
  /** As linhas desenhadas e todas as do resultado: o maior pode estar fora do corte. */
  data: CartesianPoint[]
  all: CartesianPoint[]
}) {
  const top = headline(visualization, visualization === 'BAR' ? all : data)
  if (!top) return null
  const label =
    visualization === 'BAR' ? MESSAGES.largestItem(top.label) : top.label
  return (
    <p className="flex min-w-0 shrink-0 items-baseline gap-1.5">
      <span className="shrink-0 font-semibold text-lg tabular-nums">
        {formatNumber(top.value)}
      </span>
      <span className="truncate text-muted-foreground text-xs" title={label}>
        {label}
      </span>
    </p>
  )
}

export function CartesianChartView({
  visualization,
  data,
  mapping,
  interaction,
  density = 'G',
}: CartesianChartViewProps) {
  const { ref, width } = useWidth()
  useFontsReady()
  const gradientId = `area-${useId().replace(/:/g, '')}`
  const view = cartesianCut(visualization, data, mapping.series, density)
  const mini = density === 'P'
  const config = buildChartConfig(view.series)
  const keys = view.series.map((_, i) => `s${i}`)
  const stackId = mapping.stacked ? 'a' : undefined
  const horizontal = visualization === 'BAR' && mapping.horizontal === true
  const single = view.data.length === 1
  const oneSeries = keys.length === 1

  const space = axisSpace(view.data, visualization, !mini && !horizontal, width)
  const common = {
    data: view.data,
    margin: chartMargin(mini, visualization === 'BAR', space),
  }
  const children = mini
    ? miniParts(visualization, horizontal)
    : fullParts(keys.length, horizontal, width, space.interval)

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-1">
      {mini && (
        <Headline visualization={visualization} data={view.data} all={data} />
      )}
      <div ref={ref} className="min-h-0 flex-1">
        <ChartContainer config={config} className="h-full w-full aspect-auto">
          {visualization === 'AREA' ? (
            <AreaChart {...common}>
              {oneSeries && (
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor="var(--brand-teal)"
                      stopOpacity={0.45}
                    />
                    <stop
                      offset="100%"
                      stopColor="var(--brand-cyan)"
                      stopOpacity={0.05}
                    />
                  </linearGradient>
                </defs>
              )}
              {children}
              {keys.map((key, i) => (
                <Area
                  key={key}
                  dataKey={key}
                  name={view.series[i]}
                  type="monotone"
                  stackId={stackId}
                  stroke={seriesColor(i)}
                  strokeWidth={2}
                  fill={
                    oneSeries ? `url(#${gradientId})` : `var(--color-${key})`
                  }
                  fillOpacity={oneSeries ? 1 : 0.35}
                  dot={
                    interaction
                      ? clickableDot(interaction, seriesColor(i))
                      : single
                  }
                  activeDot={activeDotProps(interaction)}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </AreaChart>
          ) : visualization === 'LINE' ? (
            <LineChart {...common}>
              {children}
              {keys.map((key, i) => (
                <Line
                  key={key}
                  dataKey={key}
                  name={view.series[i]}
                  type="monotone"
                  stroke={`var(--color-${key})`}
                  strokeWidth={2}
                  dot={
                    interaction
                      ? clickableDot(interaction, `var(--color-${key})`)
                      : single
                  }
                  activeDot={activeDotProps(interaction)}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          ) : (
            <BarChart
              {...common}
              layout={horizontal ? 'vertical' : 'horizontal'}
            >
              {children}
              {keys.map((key, i) => (
                <Bar
                  key={key}
                  dataKey={key}
                  name={view.series[i]}
                  stackId={stackId}
                  fill={`var(--color-${key})`}
                  radius={stackId ? 0 : 4}
                  isAnimationActive={false}
                >
                  {interaction &&
                    view.data.map((_, row) => (
                      <Cell
                        // biome-ignore lint/suspicious/noArrayIndexKey: a posição é a linha do resultado
                        key={`${key}-${row}`}
                        {...rowProps(interaction, row)}
                      />
                    ))}
                </Bar>
              ))}
            </BarChart>
          )}
        </ChartContainer>
      </div>
      {view.notices.map((notice) => (
        <WidgetNote key={notice}>{notice}</WidgetNote>
      ))}
    </div>
  )
}

import type { WidgetSize } from '@ninbi/contracts'
import {
  Cell,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  RadialBar,
  RadialBarChart,
} from 'recharts'
import { ChartContainer, ChartTooltip } from '@/components/ui/chart'
import { formatNumber } from '@/lib/format'
import {
  buildChartConfig,
  type CategoryItem,
  type RadarPoint,
} from '../mapping/chart-data'
import { cutSeries, radialCut, shortLabel } from '../mapping/density'
import { type RowInteraction, rowProps } from '../row-interaction'
import { WidgetNote } from '../WidgetMessage'
import { categoryTick } from './CategoryTick'
import { NinbiTooltip } from './chart-theme'
import { LegendList } from './LegendList'

const MAX_TICK = 14

export interface RadarChartViewProps {
  data: RadarPoint[]
  series: string[]
  notice?: string
  interaction?: RowInteraction
  density?: WidgetSize
}

interface TickProps {
  x?: number | string
  y?: number | string
  index?: number
  textAnchor?: 'start' | 'middle' | 'end' | 'inherit'
  payload?: { value?: string | number }
}

/** Rótulo de eixo clicável do radar (XFL-02). */
function clickableTick(interaction: RowInteraction) {
  return ({ x, y, index = 0, textAnchor, payload }: TickProps) => {
    return (
      <text
        key={`tick-${index}`}
        x={x}
        y={y}
        textAnchor={textAnchor}
        fill="var(--muted-foreground)"
        fontSize={12}
        {...rowProps(interaction, index)}
      >
        <title>{payload?.value}</title>
        {shortLabel(String(payload?.value ?? ''), MAX_TICK)}
      </text>
    )
  }
}

/** Rótulos dos eixos: nenhum no P, clicáveis com "Ao clicar", cortados se longos. */
function axisTick(
  data: RadarPoint[],
  density: WidgetSize,
  interaction?: RowInteraction,
) {
  if (density === 'P') return false
  if (interaction) return clickableTick(interaction)
  return data.some((point) => point.axis.length > MAX_TICK)
    ? categoryTick(MAX_TICK)
    : { fill: 'var(--muted-foreground)', fontSize: 12 }
}

/** Radar: um eixo por linha e um polígono por série (CHART-11, TAM-11). */
export function RadarChartView({
  data,
  series,
  notice,
  interaction,
  density = 'G',
}: RadarChartViewProps) {
  const cut = cutSeries(series, 'radar', density)
  const config = buildChartConfig(cut.series)
  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      {density !== 'P' && (
        <LegendList
          items={cut.series.map((name, i) => ({
            key: `s${i}`,
            color: config[`s${i}`]?.color ?? '',
            label: name,
          }))}
        />
      )}
      <div className="min-h-0 flex-1">
        <ChartContainer config={config} className="h-full w-full aspect-auto">
          {/* Raio menor com rótulos: os das laterais não saem do card estreito. */}
          <RadarChart data={data} outerRadius={density === 'P' ? '90%' : '68%'}>
            <ChartTooltip content={<NinbiTooltip />} />
            <PolarGrid stroke="var(--border)" />
            <PolarAngleAxis
              dataKey="axis"
              tick={axisTick(data, density, interaction)}
            />
            {cut.series.map((name, i) => (
              <Radar
                key={name}
                dataKey={`s${i}`}
                name={name}
                stroke={`var(--color-s${i})`}
                fill={`var(--color-s${i})`}
                fillOpacity={0.3}
                isAnimationActive={false}
              />
            ))}
          </RadarChart>
        </ChartContainer>
      </div>
      {cut.notice && <WidgetNote>{cut.notice}</WidgetNote>}
      {notice && <WidgetNote density={density}>{notice}</WidgetNote>}
    </div>
  )
}

export interface RadialChartViewProps {
  data: CategoryItem[]
  notice?: string
  interaction?: RowInteraction
  density?: WidgetSize
}

/** P resume o maior item ao lado das barras. */
function Largest({ item }: { item: CategoryItem }) {
  return (
    <div className="min-w-0 flex-1 self-center">
      <p className="font-semibold text-lg tabular-nums">
        {formatNumber(item.value)}
      </p>
      <p className="truncate text-muted-foreground text-xs" title={item.label}>
        {item.label}
      </p>
    </div>
  )
}

/** Radial: uma barra por linha, com o comprimento do valor (CHART-12, TAM-10). */
export function RadialChartView({
  data,
  notice,
  interaction,
  density = 'G',
}: RadialChartViewProps) {
  const cut = radialCut(data, density)
  const config = buildChartConfig(
    cut.shown.map((item) => item.label),
    'c',
  )
  const bars = cut.shown.map((item) => ({
    ...item,
    fill: `var(--color-${item.key})`,
  }))
  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="min-h-0 min-w-0 flex-1">
          <ChartContainer config={config} className="h-full w-full aspect-auto">
            <RadialBarChart
              data={bars}
              startAngle={90}
              endAngle={-180}
              innerRadius="20%"
              outerRadius={density === 'P' ? '100%' : '90%'}
            >
              <ChartTooltip content={<NinbiTooltip />} />
              <PolarAngleAxis type="number" tick={false} axisLine={false} />
              <RadialBar dataKey="value" background isAnimationActive={false}>
                {interaction &&
                  bars.map((bar, i) => (
                    <Cell
                      key={bar.key}
                      fill={bar.fill}
                      {...rowProps(interaction, i)}
                    />
                  ))}
              </RadialBar>
            </RadialBarChart>
          </ChartContainer>
        </div>
        {density === 'P' ? (
          cut.largest && <Largest item={cut.largest} />
        ) : (
          <LegendList
            column
            items={cut.shown.map((item) => ({
              key: item.key,
              color: config[item.key]?.color ?? '',
              label: item.label,
              detail: formatNumber(item.value),
            }))}
          />
        )}
      </div>
      {cut.more && <WidgetNote>{cut.more}</WidgetNote>}
      {notice && <WidgetNote density={density}>{notice}</WidgetNote>}
    </div>
  )
}

import type { WidgetSize } from '@ninbi/contracts'
import { Cell, Pie, PieChart } from 'recharts'
import { ChartContainer, ChartTooltip } from '@/components/ui/chart'
import { formatNumber } from '@/lib/format'
import { buildChartConfig, type CategoryItem } from '../mapping/chart-data'
import { percentOf, pieSlices, type Slice } from '../mapping/density'
import { NO_ROW, type RowInteraction, rowProps } from '../row-interaction'
import { WidgetNote } from '../WidgetMessage'
import { NinbiTooltip } from './chart-theme'
import { LegendList } from './LegendList'

export interface PieChartViewProps {
  data: CategoryItem[]
  donut: boolean
  notice?: string
  interaction?: RowInteraction
  density?: WidgetSize
  /** Quantos itens o G lista; os seguintes somam em "Outros". */
  largeCount?: number
}

/** A linha de cada fatia: o agregado não filtra (XFL-02). */
function sliceInteraction(
  slices: Slice[],
  interaction?: RowInteraction,
): RowInteraction | undefined {
  if (!interaction) return undefined
  return {
    ...interaction,
    rows: slices.map(({ index }) =>
      index === null ? NO_ROW : (interaction.rows[index] ?? index),
    ),
  }
}

/** P resume o maior item: porcentagem e nome ao lado da rosca. */
function Summary({ slices }: { slices: Slice[] }) {
  const top = slices[0]
  if (!top) return null
  return (
    <div className="min-w-0 flex-1 self-center">
      <p className="font-semibold text-lg tabular-nums">
        {percentOf(top.value, slices)}
      </p>
      <p className="truncate text-muted-foreground text-xs" title={top.label}>
        {top.label}
      </p>
    </div>
  )
}

/** Pizza com uma fatia por item; "Donut" vaza o centro (CHART-09, CHART-10, TAM-09). */
export function PieChartView({
  data,
  donut,
  notice,
  interaction,
  density = 'G',
  largeCount,
}: PieChartViewProps) {
  const items = pieSlices(data, density, largeCount)
  const config = buildChartConfig(
    items.map((item) => item.label),
    'c',
  )
  // O "Resto" do P é o fundo da rosca; "Outros" é uma categoria da legenda e precisa de
  // contraste com o card sem repetir a cor de nenhuma série.
  const aggregate = density === 'P' ? 'var(--muted)' : 'var(--foreground)'
  const slices = items.map((item, i) => ({
    ...item,
    key: `c${i}`,
    fill: item.index === null ? aggregate : `var(--color-c${i})`,
  }))
  const clickable = sliceInteraction(items, interaction)
  const legend = items.map((item, i) => ({
    key: `c${i}`,
    color: item.index === null ? aggregate : (config[`c${i}`]?.color ?? ''),
    label: item.label,
    detail:
      density === 'G'
        ? `${formatNumber(item.value)} · ${percentOf(item.value, items)}`
        : percentOf(item.value, items),
  }))
  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="flex min-h-0 flex-1 gap-3">
        <div className="min-h-0 min-w-0 flex-1">
          <ChartContainer config={config} className="h-full w-full aspect-auto">
            <PieChart>
              <ChartTooltip content={<NinbiTooltip />} />
              <Pie
                data={slices}
                dataKey="value"
                nameKey="label"
                innerRadius={donut || density === 'P' ? '60%' : 0}
                outerRadius={density === 'P' ? '100%' : '80%'}
                stroke="var(--card)"
                isAnimationActive={false}
              >
                {clickable &&
                  slices.map((slice, i) => (
                    <Cell
                      key={slice.key}
                      fill={slice.fill}
                      {...rowProps(clickable, i)}
                    />
                  ))}
              </Pie>
            </PieChart>
          </ChartContainer>
        </div>
        {density === 'P' ? (
          <Summary slices={items} />
        ) : (
          <LegendList items={legend} column />
        )}
      </div>
      {notice && <WidgetNote density={density}>{notice}</WidgetNote>}
    </div>
  )
}

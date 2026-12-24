import {
  type CrossFilterConfig,
  MESSAGES,
  type QueryResultDto,
  type WidgetVisualization as Visualization,
  type WidgetMapping,
  type WidgetSize,
} from '@ninbi/contracts'
import { type ReactNode, useMemo } from 'react'
import { clickValue, selectedRows } from '@/features/filters/cross-filter'
import { useOptionalFilterSession } from '@/features/filters/filter-session'
import { CartesianChartView } from './charts/CartesianChartView'
import { PieChartView } from './charts/PieChartView'
import { RadarChartView, RadialChartView } from './charts/PolarChartViews'
import { KpiView } from './KpiView'
import { ListView } from './ListView'
import { MapView } from './map/MapView'
import {
  type Built,
  buildCartesian,
  buildCategories,
  buildRadar,
  categoryRows,
  MAX_CATEGORIES,
} from './mapping/chart-data'
import {
  buildKpi,
  buildList,
  buildMapPoints,
  mapPointRows,
} from './mapping/simple-data'
import { validateMapping } from './mapping/suggest'
import { ResultTable } from './ResultTable'
import type { RowInteraction } from './row-interaction'
import { WidgetMessage } from './WidgetMessage'

export interface WidgetVisualizationProps {
  result: QueryResultDto
  visualization: string
  config: Record<string, unknown>
  /** O widget que clica: o "Ao clicar" só vale com `interactive` (visualização, não edição). */
  widgetId?: string
  interactive?: boolean
  /** Quanto mostrar (TAM-06); sem ele, tudo, como na prévia do editor. */
  density?: WidgetSize
}

const NO_ROWS: number[] = []

interface ClickBase {
  selected: Set<number>
  onRowClick: (rowIndex: number) => void
}

/** Clique e destaque do widget com "Ao clicar" (XFL-02 a XFL-08); `null` quando não há o que clicar. */
function useClickBase(
  result: QueryResultDto,
  crossFilter: CrossFilterConfig | undefined,
  widgetId: string | undefined,
  interactive: boolean | undefined,
): ClickBase | null {
  const session = useOptionalFilterSession()
  const filters = session?.filters
  const selection = session?.selection ?? null
  const toggleClick = session?.toggleClick
  return useMemo(() => {
    if (!interactive || !crossFilter || !widgetId || !filters || !toggleClick) {
      return null
    }
    const filter = filters.find((f) => f.id === crossFilter.filterId)
    if (!filter) return null
    const selected =
      selection?.widgetId === widgetId && selection.filterId === filter.id
        ? selectedRows(result, crossFilter.column, filter.type, selection.value)
        : new Set<number>()
    return {
      selected,
      onRowClick: (rowIndex) => {
        const value = clickValue(
          result,
          crossFilter.column,
          rowIndex,
          filter.type,
        )
        if (value !== undefined) toggleClick(widgetId, filter.id, value)
      },
    }
  }, [
    result,
    crossFilter,
    widgetId,
    interactive,
    filters,
    selection,
    toggleClick,
  ])
}

function withRows(
  base: ClickBase | null,
  rows: number[],
): RowInteraction | undefined {
  return base ? { ...base, rows } : undefined
}

/** Dá ao gráfico uma área de altura definida dentro do corpo do card. */
function Fill({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-0 flex-1">
      <div className="absolute inset-0 flex flex-col">{children}</div>
    </div>
  )
}

function Drawn<T>({
  built,
  density,
  children,
}: {
  built: Built<T>
  density: WidgetSize
  children: (data: T, notice?: string) => ReactNode
}) {
  if (!built.ok) {
    return built.reason === 'empty' ? (
      <WidgetMessage density={density}>{MESSAGES.queryNoData}</WidgetMessage>
    ) : (
      <WidgetMessage density={density} error>
        {built.message}
      </WidgetMessage>
    )
  }
  return <Fill>{children(built.data, built.notice)}</Fill>
}

/** Os pontos só mudam com o resultado ou o mapeamento; assim o mapa não reenquadra a cada render (MAP-05). */
function MapBody({
  result,
  mapping,
  base,
  density,
}: {
  result: QueryResultDto
  mapping: WidgetMapping['MAP']
  base: ClickBase | null
  density: WidgetSize
}) {
  const built = useMemo(
    () => buildMapPoints(result, mapping),
    [result, mapping],
  )
  const interaction = useMemo(
    () => withRows(base, mapPointRows(result, mapping)),
    [base, result, mapping],
  )
  return (
    <Drawn built={built} density={density}>
      {(points, notice) => (
        <MapView
          points={points}
          notice={notice}
          interaction={interaction}
          density={density}
        />
      )}
    </Drawn>
  )
}

/** Só o G corta linhas: ele lista as 12 primeiras e soma as outras. */
function pieNotice(total: number, density: WidgetSize): string | undefined {
  return density === 'G' && total > MAX_CATEGORIES
    ? MESSAGES.categoriesCut(MAX_CATEGORIES, total)
    : undefined
}

/** O radial pequeno e médio resume todas as linhas; o grande mantém o corte de 12. */
function categoryLimit(density: WidgetSize): number {
  return density === 'G' ? MAX_CATEGORIES : Number.POSITIVE_INFINITY
}

/** Mostra o resultado na visualização do widget; sem mapeamento completo, cai na tabela (VIZ-12, VIZ-13, VIZ-18). */
export function WidgetVisualization({
  result,
  visualization,
  config,
  widgetId,
  interactive,
  density = 'G',
}: WidgetVisualizationProps) {
  const crossFilter = config.crossFilter as CrossFilterConfig | undefined
  const base = useClickBase(result, crossFilter, widgetId, interactive)
  const v = visualization as Visualization
  const mapping = config.mapping as Record<string, unknown> | undefined
  if (
    v === 'TABLE' ||
    !mapping ||
    validateMapping(v, mapping as Parameters<typeof validateMapping>[1])
  ) {
    return result.rows.length === 0 ? (
      <WidgetMessage density={density}>{MESSAGES.queryNoData}</WidgetMessage>
    ) : (
      <ResultTable
        result={result}
        interaction={withRows(base, NO_ROWS)}
        density={density}
      />
    )
  }

  switch (v) {
    case 'AREA':
    case 'BAR':
    case 'LINE': {
      const m = mapping as WidgetMapping['BAR']
      return (
        <Drawn built={buildCartesian(result, m)} density={density}>
          {(data) => (
            <CartesianChartView
              visualization={v}
              data={data}
              mapping={m}
              interaction={withRows(base, NO_ROWS)}
              density={density}
            />
          )}
        </Drawn>
      )
    }
    case 'PIE': {
      const m = mapping as WidgetMapping['PIE']
      // Todas as linhas: a porcentagem é sobre o total, em qualquer tamanho (TAM-09).
      const all = Number.POSITIVE_INFINITY
      return (
        <Drawn built={buildCategories(result, m, 'PIE', all)} density={density}>
          {(data) => {
            const rows = categoryRows(result, m, 'PIE', all)
            return (
              <PieChartView
                data={data}
                donut={m.donut}
                notice={pieNotice(result.rows.length, density)}
                interaction={withRows(base, rows)}
                density={density}
                largeCount={rows.filter((row) => row < MAX_CATEGORIES).length}
              />
            )
          }}
        </Drawn>
      )
    }
    case 'RADIAL': {
      const m = mapping as WidgetMapping['RADIAL']
      const limit = categoryLimit(density)
      return (
        <Drawn
          built={buildCategories(result, m, 'RADIAL', limit)}
          density={density}
        >
          {(data, notice) => (
            <RadialChartView
              data={data}
              notice={notice}
              interaction={withRows(
                base,
                categoryRows(result, m, 'RADIAL', limit),
              )}
              density={density}
            />
          )}
        </Drawn>
      )
    }
    case 'RADAR': {
      const m = mapping as WidgetMapping['RADAR']
      return (
        <Drawn built={buildRadar(result, m)} density={density}>
          {(data, notice) => (
            <RadarChartView
              data={data}
              series={m.series}
              notice={notice}
              interaction={withRows(base, NO_ROWS)}
              density={density}
            />
          )}
        </Drawn>
      )
    }
    case 'KPI': {
      const m = mapping as WidgetMapping['KPI']
      return (
        <Drawn built={buildKpi(result, m)} density={density}>
          {(data) => <KpiView data={data} column={m.value} density={density} />}
        </Drawn>
      )
    }
    case 'LIST':
      return (
        <Drawn
          built={buildList(result, mapping as WidgetMapping['LIST'])}
          density={density}
        >
          {(data) => (
            <ListView
              data={data}
              interaction={withRows(base, NO_ROWS)}
              density={density}
            />
          )}
        </Drawn>
      )
    case 'MAP':
      return (
        <MapBody
          result={result}
          mapping={mapping as WidgetMapping['MAP']}
          base={base}
          density={density}
        />
      )
  }
}

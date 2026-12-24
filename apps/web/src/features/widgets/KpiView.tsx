import type { WidgetSize } from '@ninbi/contracts'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { KpiData } from './mapping/simple-data'

const VALUE_SIZE: Record<WidgetSize, string> = {
  P: 'text-[26px]',
  M: 'text-[38px]',
  G: 'text-[48px]',
}

/** Valor em destaque e, quando há variação, o chip com seta e porcentagem (KPI-01 a KPI-05). */
export function KpiView({
  data,
  column,
  density = 'G',
}: {
  data: KpiData
  /** Nome da coluna do valor, mostrado em M e G (TAM-12). */
  column?: string
  density?: WidgetSize
}) {
  const up = data.direction === 'up'
  const flat = data.direction === 'flat'
  return (
    <div className="flex h-full min-h-0 flex-col justify-center gap-2">
      <p
        title={data.value}
        className={cn(
          'shrink-0 truncate font-semibold leading-tight tabular-nums',
          VALUE_SIZE[density],
        )}
      >
        {data.value}
      </p>
      {data.direction !== null && (
        <Badge
          variant="ghost"
          data-direction={data.direction}
          className={cn(
            'shrink-0 gap-1 px-2 py-1',
            flat && 'bg-muted text-muted-foreground',
            up && 'bg-primary/15 text-accent-text',
            data.direction === 'down' && 'bg-destructive/15 text-destructive',
          )}
        >
          {up && <ArrowUp role="img" aria-label="alta" />}
          {data.direction === 'down' && (
            <ArrowDown role="img" aria-label="queda" />
          )}
          {data.changeLabel}
        </Badge>
      )}
      {density !== 'P' && column !== undefined && (
        <p title={column} className="truncate text-muted-foreground text-xs">
          {column}
        </p>
      )}
    </div>
  )
}

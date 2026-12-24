import type { WidgetSize } from '@ninbi/contracts'
import { cn } from '@/lib/utils'
import { listCut } from './mapping/density'
import type { ListItemData } from './mapping/simple-data'
import { type RowInteraction, rowHtmlProps } from './row-interaction'
import { WidgetNote } from './WidgetMessage'

/** Lista compacta: uma linha por linha do resultado, que rola dentro do card (LIST-01 a LIST-04). */
export function ListView({
  data,
  interaction,
  density = 'G',
}: {
  data: ListItemData[]
  interaction?: RowInteraction
  density?: WidgetSize
}) {
  const cut = listCut(data.length, density)
  const compact = density === 'P'
  const list = (
    <ul
      className={cn(
        'min-h-0 flex-1 divide-y divide-border',
        compact ? 'overflow-hidden' : 'overflow-y-auto',
      )}
    >
      {data.slice(0, cut.shown).map((item, index) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: linhas do resultado não têm identidade própria
          key={index}
          className={cn('flex items-center gap-3', compact ? 'py-0.5' : 'py-2')}
          {...rowHtmlProps(interaction, index)}
        >
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium" title={item.primary}>
              {item.primary}
            </p>
            {cut.secondary && item.secondary !== null && (
              <p
                className="truncate text-sm text-muted-foreground"
                title={item.secondary}
              >
                {item.secondary}
              </p>
            )}
          </div>
          {item.values.slice(0, cut.values).map((value, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: até dois valores, na ordem fixa das colunas
              key={i}
              title={value}
              className="max-w-[45%] shrink-0 truncate text-sm tabular-nums"
            >
              {value}
            </span>
          ))}
        </li>
      ))}
    </ul>
  )
  if (!cut.more) return list
  return (
    <>
      {list}
      <WidgetNote>{cut.more}</WidgetNote>
    </>
  )
}

export interface LegendItem {
  key: string
  color: string
  label: string
  /** Números ao lado do nome (valor, porcentagem). */
  detail?: string
}

/** Legenda em texto: nome cortado com reticências e inteiro na dica (TAM-24). */
export function LegendList({
  items,
  column,
}: {
  items: LegendItem[]
  /** Uma por linha, ao lado do gráfico; sem isso, em linha acima dele. */
  column?: boolean
}) {
  return (
    <ul
      className={
        column
          ? 'flex max-h-full min-w-0 flex-1 flex-col gap-1 self-center overflow-auto text-xs'
          : 'flex shrink-0 flex-wrap justify-center gap-x-3 gap-y-1 text-xs'
      }
    >
      {items.map((item) => (
        <li key={item.key} className="flex min-w-0 items-center gap-1.5">
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-[2px]"
            style={{ backgroundColor: item.color }}
          />
          <span className="truncate text-muted-foreground" title={item.label}>
            {item.label}
          </span>
          {item.detail && (
            <span className="shrink-0 tabular-nums">{item.detail}</span>
          )}
        </li>
      ))}
    </ul>
  )
}

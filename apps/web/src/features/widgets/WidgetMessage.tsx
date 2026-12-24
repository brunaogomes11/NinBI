import type { WidgetSize } from '@ninbi/contracts'
import { cn } from '@/lib/utils'

/** Aviso de estado do card; no P ocupa até 3 linhas, com o texto inteiro na dica (TAM-23). */
export function WidgetMessage({
  children,
  density,
  error,
}: {
  children: string
  density: WidgetSize
  error?: boolean
}) {
  const compact = density === 'P'
  return (
    <p
      role={error ? 'alert' : undefined}
      title={compact ? children : undefined}
      className={cn(
        'text-sm',
        error ? 'text-destructive' : 'text-muted-foreground',
        compact && 'line-clamp-3 shrink-0',
      )}
    >
      {children}
    </p>
  )
}

/** Rodapé discreto ("+N itens", "Mostrando X de N"), sempre numa linha. */
export function WidgetNote({
  children,
  density,
}: {
  children: string
  density?: WidgetSize
}) {
  return (
    <p
      title={density === 'P' ? children : undefined}
      className="shrink-0 truncate text-xs text-muted-foreground"
    >
      {children}
    </p>
  )
}

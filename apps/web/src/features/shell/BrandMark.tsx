import { cn } from '@/lib/utils'

export function BrandMark({
  className,
  symbolOnly = false,
}: {
  className?: string
  symbolOnly?: boolean
}) {
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <img src="/brand/ninbi-symbol.png" alt="" className="size-8" />
      <span
        className={cn(
          'brand-wordmark text-foreground',
          symbolOnly && 'sr-only',
        )}
      >
        Nin<span className="text-accent-text">BI</span>
      </span>
    </div>
  )
}

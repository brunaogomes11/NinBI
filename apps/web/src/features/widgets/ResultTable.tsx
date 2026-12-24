import {
  MESSAGES,
  type QueryResultDto,
  type WidgetSize,
} from '@ninbi/contracts'
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { tableCut } from './mapping/density'
import { type RowInteraction, rowHtmlProps } from './row-interaction'
import {
  formatCell,
  nextSort,
  paginate,
  type SortState,
  sortRowIndexes,
} from './table-rules'
import { WidgetNote } from './WidgetMessage'

function ariaSort(
  sort: SortState | null,
  column: number,
): 'ascending' | 'descending' | 'none' {
  if (sort?.column !== column) return 'none'
  return sort.direction === 'asc' ? 'ascending' : 'descending'
}

function SortIcon({
  sort,
  column,
}: {
  sort: SortState | null
  column: number
}) {
  if (sort?.column !== column) {
    return <ChevronsUpDown aria-hidden="true" className="size-3.5 opacity-50" />
  }
  return sort.direction === 'asc' ? (
    <ArrowUp aria-hidden="true" className="size-3.5" />
  ) : (
    <ArrowDown aria-hidden="true" className="size-3.5" />
  )
}

const CELL = 'max-w-60 truncate'

function Pager({
  page,
  pageCount,
  onPage,
}: {
  page: number
  pageCount: number
  onPage: (page: number) => void
}) {
  if (pageCount <= 1) return null
  return (
    <div className="flex items-center justify-end gap-2 text-sm">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        Página anterior
      </Button>
      <span>
        Página {page} de {pageCount}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={page >= pageCount}
        onClick={() => onPage(page + 1)}
      >
        Próxima página
      </Button>
    </div>
  )
}

/** Cabeçalho de uma coluna; no P é só o nome, sem ordenar. */
function HeaderCell({
  name,
  column,
  sort,
  onSort,
}: {
  name: string
  column: number
  sort: SortState | null
  onSort?: (column: number) => void
}) {
  if (!onSort) {
    return (
      <TableHead className={CELL} title={name}>
        {name}
      </TableHead>
    )
  }
  return (
    <TableHead className={CELL} title={name} aria-sort={ariaSort(sort, column)}>
      <button
        type="button"
        onClick={() => onSort(column)}
        className="inline-flex max-w-full items-center gap-1 font-medium"
      >
        <span className="truncate">{name}</span>
        <SortIcon sort={sort} column={column} />
      </button>
    </TableHead>
  )
}

/** Clique nas linhas da tabela: `rows` é indexado pela posição original da linha (XFL-02). */
export function ResultTable({
  result,
  interaction,
  density = 'G',
}: {
  result: QueryResultDto
  interaction?: RowInteraction
  density?: WidgetSize
}) {
  const [chosenSort, setSort] = useState<SortState | null>(null)
  const [page, setPage] = useState(1)
  const cut = tableCut(result.columns.length, result.rows.length, density)
  const compact = cut.rows !== null
  // Ordenação por uma coluna que o tamanho não mostra não vale, e no P não há ordenação.
  const sort =
    !compact && chosenSort && chosenSort.column < cut.columns
      ? chosenSort
      : null

  // Posições originais das linhas, na ordem mostrada: o clique usa a linha de origem.
  const sorted = useMemo(
    () =>
      sort
        ? sortRowIndexes(result.rows, sort.column, sort.direction)
        : result.rows.map((_, index) => index),
    [result.rows, sort],
  )
  const current = paginate(sorted, page)
  const shown = cut.rows === null ? current.rows : sorted.slice(0, cut.rows)

  function toggleSort(column: number) {
    setSort(nextSort(sort, column))
    setPage(1)
  }

  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col',
        compact ? 'gap-1' : 'gap-2',
      )}
    >
      {result.truncated ? (
        <WidgetNote density={density}>
          {MESSAGES.rowsTruncated(result.rowLimit)}
        </WidgetNote>
      ) : null}
      <div
        className={cn(
          'min-h-0 flex-1',
          compact ? 'overflow-hidden' : 'overflow-auto',
        )}
      >
        <table
          className={cn(
            'w-full caption-bottom text-sm',
            compact && 'table-fixed [&_td]:py-0.5 [&_th]:h-6',
          )}
        >
          <TableHeader className="sticky top-0 z-10 bg-card">
            <TableRow>
              {result.columns.slice(0, cut.columns).map((name, column) => (
                <HeaderCell
                  // biome-ignore lint/suspicious/noArrayIndexKey: colunas repetidas só se distinguem pela posição
                  key={column}
                  name={name}
                  column={column}
                  sort={sort}
                  onSort={compact ? undefined : toggleSort}
                />
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((original) => (
              <TableRow key={original} {...rowHtmlProps(interaction, original)}>
                {(result.rows[original] ?? [])
                  .slice(0, cut.columns)
                  .map((value, column) => (
                    <TableCell
                      // biome-ignore lint/suspicious/noArrayIndexKey: colunas repetidas só se distinguem pela posição
                      key={column}
                      className={CELL}
                      title={formatCell(value)}
                    >
                      {formatCell(value)}
                    </TableCell>
                  ))}
              </TableRow>
            ))}
          </TableBody>
        </table>
      </div>
      {cut.notice ? <WidgetNote>{cut.notice}</WidgetNote> : null}
      {compact ? null : (
        <Pager
          page={current.page}
          pageCount={current.pageCount}
          onPage={setPage}
        />
      )}
    </div>
  )
}

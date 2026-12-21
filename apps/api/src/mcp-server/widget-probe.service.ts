import { Inject, Injectable } from '@nestjs/common'
import type { DashboardFilter, QueryParamValue } from '@ninbi/contracts'
import type { SessionUser } from '../auth/session.service'
import { AppError } from '../common/app-error'
import { QueryService } from '../queries/query.service'
import type { DraftWidget } from './dashboard-operations'

/** No máximo esta quantidade de widgets é executada por chamada; os demais voltam `skipped` (AD-145). */
export const MAX_PROBES = 20

export type WidgetProbe =
  | { widgetId: string; title: string; columns: string[] }
  | {
      widgetId: string
      title: string
      error: { code: string; message: string }
    }
  | { widgetId: string; title: string; skipped: true }

/** Valor padrão de cada parâmetro dos filtros, como o painel usa ao abrir. */
function defaultParams(
  filters: DashboardFilter[],
): Record<string, QueryParamValue> {
  const params: Record<string, QueryParamValue> = {}
  for (const filter of filters) {
    const value = filter.defaultValue as unknown
    if (filter.type === 'DATE_RANGE') {
      const range = (value ?? {}) as {
        start?: string | null
        end?: string | null
      }
      params[`${filter.parameter}_inicio`] = range.start
        ? { kind: 'date', value: range.start }
        : null
      params[`${filter.parameter}_fim`] = range.end
        ? { kind: 'date', value: range.end }
        : null
    } else if (filter.type === 'DATE') {
      params[filter.parameter] =
        typeof value === 'string' ? { kind: 'date', value } : null
    } else {
      params[filter.parameter] = (value ?? null) as QueryParamValue
    }
  }
  return params
}

/** Executa uma vez cada widget criado ou alterado e devolve só as colunas ou o erro, nunca linhas (MCPS-26). */
@Injectable()
export class WidgetProbeService {
  constructor(@Inject(QueryService) private readonly queries: QueryService) {}

  async probe(
    user: SessionUser,
    connectionId: string | null,
    widgets: DraftWidget[],
    filters: DashboardFilter[],
  ): Promise<WidgetProbe[]> {
    const params = defaultParams(filters)
    const probes: WidgetProbe[] = []
    for (const [position, widget] of widgets.entries()) {
      if (
        position >= MAX_PROBES ||
        widget.cypher === null ||
        connectionId === null
      ) {
        probes.push({ widgetId: widget.id, title: widget.title, skipped: true })
        continue
      }
      try {
        const result = await this.queries.run({
          userId: user.id,
          connectionId,
          cypher: widget.cypher,
          params,
          widgetId: widget.id,
          maxRows: 1,
        })
        probes.push({
          widgetId: widget.id,
          title: widget.title,
          columns: result.columns,
        })
      } catch (error) {
        probes.push({
          widgetId: widget.id,
          title: widget.title,
          error:
            error instanceof AppError
              ? { code: error.code, message: error.message }
              : { code: 'QUERY_FAILED', message: 'A consulta falhou' },
        })
      }
    }
    return probes
  }
}
